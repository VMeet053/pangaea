"""
Dashboard metrics — scoped by role:
  CEO          → global metrics
  Director     → country-scoped metrics
  Branch Admin → branch-scoped metrics
"""
from fastapi import APIRouter, Depends
from datetime import datetime, timezone, timedelta
from calendar import monthrange
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from bson import ObjectId
from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query
from utils.financial_year import apply_financial_year

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])

DashboardPeriod = Literal["today", "week", "month", "six_months", "year", "all"]


def _period_start(period, timezone_name="UTC"):
    try:
        local_timezone = ZoneInfo(timezone_name)
    except (TypeError, ValueError, ZoneInfoNotFoundError):
        local_timezone = timezone.utc
    now = datetime.now(local_timezone)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "today":
        return today
    if period == "week":
        return today - timedelta(days=today.weekday())
    if period == "month":
        return today.replace(day=1)
    if period == "six_months":
        year, month = now.year, now.month - 6
        while month <= 0:
            year -= 1
            month += 12
        day = min(now.day, monthrange(year, month)[1])
        return now.replace(year=year, month=month, day=day)
    if period == "year":
        return today.replace(month=1, day=1)
    return None


def _payment_currency_summary(lead_match, period, timezone_name="UTC", current_user=None):
    invoice_pipeline = []
    start = _period_start(period, timezone_name)
    if start:
        start = start.astimezone(timezone.utc)
    invoice_match = {"status": {"$ne": "VOID"}}
    if start:
        invoice_match["createdAt"] = {"$gte": start}
    if current_user:
        invoice_match = apply_financial_year(invoice_match, current_user, "createdAt")
    invoice_pipeline.append({"$match": invoice_match})
    if lead_match:
        invoice_pipeline.extend([
            {"$lookup": {
                "from": "leads",
                "let": {"invoiceLeadId": "$leadId"},
                "pipeline": [
                    {"$match": {"$expr": {"$eq": ["$_id", "$$invoiceLeadId"]}}},
                    {"$match": lead_match},
                    {"$project": {"_id": 1}},
                ],
                "as": "accessibleLead",
            }},
            {"$match": {"accessibleLead.0": {"$exists": True}}},
        ])
    invoice_pipeline.extend([
        {"$group": {
            "_id": {"$ifNull": ["$currency", "AUD"]},
            "received": {"$sum": {"$ifNull": ["$paidAmount", 0]}},
            "outstanding": {"$sum": {"$cond": [
                {"$gt": [
                    {"$ifNull": ["$totalAmount", 0]},
                    {"$ifNull": ["$paidAmount", 0]},
                ]},
                {"$subtract": [
                    {"$ifNull": ["$totalAmount", 0]},
                    {"$ifNull": ["$paidAmount", 0]},
                ]},
                0,
            ]}},
            "paidInvoices": {"$sum": {"$cond": [{"$and": [
                {"$gt": [{"$ifNull": ["$totalAmount", 0]}, 0]},
                {"$gte": [
                    {"$ifNull": ["$paidAmount", 0]},
                    {"$ifNull": ["$totalAmount", 0]},
                ]},
            ]}, 1, 0]}},
            "partialInvoices": {"$sum": {"$cond": [{"$and": [
                {"$gt": [{"$ifNull": ["$paidAmount", 0]}, 0]},
                {"$lt": [
                    {"$ifNull": ["$paidAmount", 0]},
                    {"$ifNull": ["$totalAmount", 0]},
                ]},
            ]}, 1, 0]}},
            "pendingInvoices": {"$sum": {"$cond": [{"$and": [
                {"$gt": [{"$ifNull": ["$totalAmount", 0]}, 0]},
                {"$lte": [{"$ifNull": ["$paidAmount", 0]}, 0]},
            ]}, 1, 0]}},
        }},
        {"$sort": {"_id": 1}},
    ])
    return list(db.invoices.aggregate(invoice_pipeline))


def _serialize_payment_currency_summary(rows):
    return [{
        "currency": str(row.get("_id") or "AUD").upper(),
        "received": float(row.get("received", 0) or 0),
        "outstanding": float(row.get("outstanding", 0) or 0),
        "paidInvoices": row.get("paidInvoices", 0),
        "partialInvoices": row.get("partialInvoices", 0),
        "pendingInvoices": row.get("pendingInvoices", 0),
    } for row in rows]


@router.get("/recent-leads")
def get_recent_leads(current_user=Depends(get_current_user)):
    """Return leads created in the last seven days within the user's scope."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=7)
    query = apply_financial_year({**get_lead_scope_query(current_user), "createdAt": {"$gte": cutoff}}, current_user, "createdAt")
    leads = list(db.leads.find(query, {
        "_id": 1,
        "leadCode": 1,
        "leadNo": 1,
        "fullName": 1,
        "branchId": 1,
        "leadStatus": 1,
        "createdAt": 1,
    }).sort("createdAt", -1).limit(100))
    branch_ids = [lead["branchId"] for lead in leads if lead.get("branchId")]
    branches = {
        branch["_id"]: branch.get("name", "Unknown")
        for branch in db.branches.find({"_id": {"$in": branch_ids}}, {"name": 1})
    } if branch_ids else {}

    return [{
        "_id": str(lead["_id"]),
        "leadCode": lead.get("leadCode") or f"LEAD-{str(lead.get('leadNo') or 1).zfill(4)}",
        "fullName": lead.get("fullName") or "Unnamed Lead",
        "branchName": branches.get(lead.get("branchId"), "Unassigned"),
        "leadStatus": lead.get("leadStatus", "NEW"),
        "createdAt": lead.get("createdAt").isoformat() if lead.get("createdAt") else None,
    } for lead in leads]


@router.get("/metrics")
def get_metrics(current_user=Depends(get_current_user)):
    lead_scope = get_lead_scope_query(current_user)
    lead_match = apply_financial_year(lead_scope, current_user, "createdAt")
    counts = next(db.leads.aggregate([
        {"$match": lead_match},
        {"$group": {
            "_id": None,
            "totalLeads": {"$sum": 1},
            "newEnquiries": {"$sum": {"$cond": [{"$eq": ["$leadStatus", "NEW"]}, 1, 0]}},
            # The Leads UI labels CONTACTED as Assigned.
            "activeCases": {"$sum": {"$cond": [{"$eq": ["$leadStatus", "CONTACTED"]}, 1, 0]}},
            "onHold": {"$sum": {"$cond": [{"$eq": ["$leadStatus", "ON_HOLD"]}, 1, 0]}},
            "approvedCases": {"$sum": {"$cond": [{"$eq": ["$leadStatus", "QUALIFIED"]}, 1, 0]}},
            "rejectedCases": {"$sum": {"$cond": [{"$eq": ["$leadStatus", "LOST"]}, 1, 0]}},
        }},
    ]), {})

    payment_currencies = _payment_currency_summary(lead_scope, "all", current_user=current_user)

    return {
        "newEnquiries": counts.get("newEnquiries", 0),
        "activeCases": counts.get("activeCases", 0),
        "onHold": counts.get("onHold", 0),
        "approvedCases": counts.get("approvedCases", 0),
        "rejectedCases": counts.get("rejectedCases", 0),
        "totalLeads": counts.get("totalLeads", 0),
        "role": current_user["role"],
        "scope": current_user.get("country", "Global"),
        "paymentCurrencies": _serialize_payment_currency_summary(payment_currencies),
    }


@router.get("/charts")
def get_chart_data(
    lead_period: DashboardPeriod = "all",
    payment_period: DashboardPeriod = "all",
    timezone_name: str = "UTC",
    current_user=Depends(get_current_user),
):
    lead_scope = get_lead_scope_query(current_user)
    lead_match = apply_financial_year(lead_scope, current_user, "createdAt")
    lead_start = _period_start(lead_period, timezone_name)
    if lead_start:
        lead_start = lead_start.astimezone(timezone.utc)
    lead_conditions = [lead_match] if lead_match else []
    if lead_start:
        lead_conditions.append({"createdAt": {"$gte": lead_start}})
    lead_query = {"$and": lead_conditions} if len(lead_conditions) > 1 else (lead_conditions[0] if lead_conditions else {})
    lead_rows = list(db.leads.aggregate([
        {"$match": lead_query},
        {"$group": {"_id": {"$ifNull": ["$leadStatus", "NEW"]}, "count": {"$sum": 1}}},
    ]))
    lead_counts = {row["_id"]: row["count"] for row in lead_rows}
    payment_currencies = _payment_currency_summary(lead_scope, payment_period, timezone_name, current_user)
    return {
        "leadCounts": {
            "NEW": lead_counts.get("NEW", 0),
            "CONTACTED": lead_counts.get("CONTACTED", 0),
            "ON_HOLD": lead_counts.get("ON_HOLD", 0),
            "QUALIFIED": lead_counts.get("QUALIFIED", 0),
            "LOST": lead_counts.get("LOST", 0),
        },
        "paymentCurrencies": _serialize_payment_currency_summary(payment_currencies),
    }
