"""CEO-only activity log queries and authenticated CRM page-visit events."""
from datetime import date, datetime, time, timedelta, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, Query
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, Field

from middleware.auth import get_current_user, require_ceo
from utils.db import db
from utils.financial_year import apply_financial_year

router = APIRouter(prefix="/api/audit-logs", tags=["audit-logs"])

PAGE_NAMES = {
    "/dashboard": "Dashboard",
    "/immigration": "Immigration Pipeline",
    "/client-portal": "Client Portal",
    "/profile": "My Profile",
    "/leads": "Leads",
    "/leads/new": "New Lead",
    "/agreements": "Agreements",
    "/finance": "Finance",
    "/attendance": "Attendance",
    "/tasks": "Tasks",
    "/appointments": "Appointments",
    "/hr": "HR Management",
    "/branches": "Branches",
    "/branch-admins": "Branch Admins",
    "/directors": "Directors",
    "/trash": "Trash",
    "/activity-logs": "Activity Logs",
}


def describe_audit_event(item):
    resource = item.get("resource", "")
    source = item.get("source")
    method = item.get("method", "")
    if source == "page_view":
        page = PAGE_NAMES.get(resource)
        if not page and resource.startswith("/leads/"):
            page = "Lead Details"
        page = page or "CRM page"
        return page, f"Opened the {page} page"

    if resource in {"/api/immigration/search", "/api/public/search"}:
        return "Immigration Search", "Searched immigration records"
    if resource in {"/api/auth/login", "/api/auth/google/login", "/api/auth/mfa"}:
        return "Login", "Signed in"
    if resource == "/api/auth/logout":
        return "Login", "Signed out"
    if resource in {"/api/auth/create-user", "/api/auth/google/create-account"}:
        return "Account Management", "Created a user account"

    parts = [part for part in resource.strip("/").split("/") if part]
    subject = parts[1].replace("-", " ").replace("_", " ").title() if len(parts) > 1 else "CRM data"
    if subject in {"Leads", "Lead"}:
        subject = "lead"
    elif subject in {"Cases", "Case"}:
        subject = "immigration case"
    elif subject in {"Users", "User"}:
        subject = "user account"
    elif subject in {"Activities", "Activity"}:
        subject = "client activity"
    elif subject == "Finance":
        subject = "finance record"
    elif subject == "Hr":
        subject = "HR record"
    else:
        subject = subject.lower() or "CRM data"

    if method == "POST":
        verb = "Created or submitted"
    elif method in {"PUT", "PATCH"}:
        verb = "Updated"
    elif method == "DELETE":
        verb = "Deleted"
    else:
        verb = item.get("action", "Activity")
    return subject.title(), f"{verb} {subject}"


class PageVisit(BaseModel):
    path: str = Field(min_length=1, max_length=300)


@router.post("/page-view", status_code=201)
def record_page_visit(event: PageVisit, current_user=Depends(get_current_user)):
    """Record the CRM route a signed-in user opened; do not accept client data."""
    db.audit_logs.insert_one({
        "userId": ObjectId(str(current_user["_id"])),
        "userName": current_user.get("name", "Unknown user"),
        "role": current_user.get("role", "Unknown"),
        "action": "Opened page",
        "resource": event.path,
        "source": "page_view",
        "createdAt": datetime.now(timezone.utc),
    })
    return {"ok": True}


@router.get("")
def list_audit_logs(
    from_date: date | None = Query(default=None, alias="from"),
    to_date: date | None = Query(default=None, alias="to"),
    user_id: str | None = Query(default=None, alias="userId"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    current_user=Depends(require_ceo),
):
    query = {}
    created_at = {}
    if from_date:
        created_at["$gte"] = datetime.combine(from_date, time.min, tzinfo=timezone.utc)
    if to_date:
        # Inclusive date filter: use the following midnight as an exclusive bound.
        created_at["$lt"] = datetime.combine(to_date, time.min, tzinfo=timezone.utc) + timedelta(days=1)
    if created_at:
        query["createdAt"] = created_at
    if user_id and user_id != "all":
        if not ObjectId.is_valid(user_id):
            return {"items": [], "total": 0, "page": page, "pageSize": page_size, "users": []}
        query["userId"] = ObjectId(user_id)

    query = apply_financial_year(query, current_user, "createdAt")

    offset = (page - 1) * page_size
    items = list(db.audit_logs.find(query).sort("createdAt", -1).skip(offset).limit(page_size))
    for item in items:
        item["id"] = str(item.pop("_id"))
        item["userId"] = str(item["userId"])
        item["pageName"], item["details"] = describe_audit_event(item)
    users = list(db.users.find({}, {"name": 1, "role": 1}).sort("name", 1))
    for user in users:
        user["id"] = str(user.pop("_id"))
    return jsonable_encoder({
        "items": items,
        "total": db.audit_logs.count_documents(query),
        "page": page,
        "pageSize": page_size,
        "users": users,
    })
