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
    leads = list(db.leads.find(query).sort("createdAt", -1).limit(100))
    branch_ids = [lead["branchId"] for lead in leads if lead.get("branchId")]
    branches = {
        branch["_id"]: branch.get("name", "Unknown")
        for branch in db.branches.find({"_id": {"$in": branch_ids}})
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

    new_enquiries = db.leads.count_documents({**lead_match, "leadStatus": "NEW"})
    total_leads = db.leads.count_documents(lead_match)
    on_hold = db.leads.count_documents({**lead_match, "leadStatus": "ON_HOLD"})

    # The Leads UI labels CONTACTED as Assigned.
    active_cases = db.leads.count_documents({**lead_match, "leadStatus": "CONTACTED"})
    approved_cases = db.leads.count_documents({**lead_match, "leadStatus": "QUALIFIED"})
    rejected_cases = db.leads.count_documents({**lead_match, "leadStatus": "LOST"})

    return {
        "newEnquiries": new_enquiries,
        "activeCases": active_cases,
        "onHold": on_hold,
        "approvedCases": approved_cases,
        "rejectedCases": rejected_cases,
        "totalLeads": total_leads,
        "role": current_user["role"],
        "scope": current_user.get("country", "Global"),
    }
