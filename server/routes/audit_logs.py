"""CEO-only activity log queries and authenticated CRM page-visit events."""
from datetime import date, datetime, time, timedelta, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, Query
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, Field

from middleware.auth import get_current_user, require_ceo
from utils.db import db

router = APIRouter(prefix="/api/audit-logs", tags=["audit-logs"])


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

    offset = (page - 1) * page_size
    items = list(db.audit_logs.find(query).sort("createdAt", -1).skip(offset).limit(page_size))
    for item in items:
        item["id"] = str(item.pop("_id"))
        item["userId"] = str(item["userId"])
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
