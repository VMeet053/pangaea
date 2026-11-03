"""
Dashboard metrics — scoped by role:
  CEO          → global metrics
  Director     → country-scoped metrics
  Branch Admin → branch-scoped metrics
"""
from fastapi import APIRouter, Depends
from datetime import datetime, timezone, timedelta
from bson import ObjectId
from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/recent-leads")
def get_recent_leads(current_user=Depends(get_current_user)):
    """Return leads created in the last seven days within the user's scope."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=7)
    query = {**get_lead_scope_query(current_user), "createdAt": {"$gte": cutoff}}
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
    lead_match = get_lead_scope_query(current_user)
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

    return {
        "newEnquiries": counts.get("newEnquiries", 0),
        "activeCases": counts.get("activeCases", 0),
        "onHold": counts.get("onHold", 0),
        "approvedCases": counts.get("approvedCases", 0),
        "rejectedCases": counts.get("rejectedCases", 0),
        "totalLeads": counts.get("totalLeads", 0),
        "role": current_user["role"],
        "scope": current_user.get("country", "Global"),
    }
