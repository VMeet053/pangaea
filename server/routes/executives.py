"""Read-only-for-staff organizational chart with CEO-managed entries."""
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from middleware.auth import get_current_user
from utils.db import db
from utils.permissions import user_has_permission


router = APIRouter(prefix="/api/executives", tags=["executives"])


class ExecutiveNodePayload(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=100)
    email: str = Field(default="", max_length=254)
    parentId: str | None = None


def _require_ceo(user):
    roles = {str(user.get("role") or "").strip().upper(), str(user.get("systemRole") or "").strip().upper()}
    if "CEO" not in roles and "MASTER_ADMIN" not in roles and not user_has_permission(user, "executive", "entry"):
        raise HTTPException(status_code=403, detail="Executive Entry permission is required to edit the chart.")


def _node_id(value):
    if not ObjectId.is_valid(str(value or "")):
        raise HTTPException(status_code=404, detail="Executive chart entry not found.")
    return ObjectId(str(value))


def _parent_id(value):
    parent_id = str(value or "").strip()
    if not parent_id:
        return None
    parsed = _node_id(parent_id)
    if not db.executiveChart.find_one({"_id": parsed}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Selected manager was not found.")
    return str(parsed)


def _serialize(node):
    return {
        "_id": str(node["_id"]),
        "name": node.get("name") or "",
        "title": node.get("title") or "",
        "email": node.get("email") or "",
        "parentId": str(node["parentId"]) if node.get("parentId") else None,
        "order": int(node.get("order") or 0),
        "updatedAt": node.get("updatedAt").isoformat() if isinstance(node.get("updatedAt"), datetime) else "",
    }


@router.get("")
def list_executive_chart(current_user=Depends(get_current_user)):
    nodes = db.executiveChart.find({}).sort([("order", 1), ("name", 1)])
    return [_serialize(node) for node in nodes]


@router.post("")
def create_executive_node(payload: ExecutiveNodePayload, current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    name = payload.name.strip()
    title = payload.title.strip()
    if not name or not title:
        raise HTTPException(status_code=400, detail="Enter a name and role title.")
    parent_id = _parent_id(payload.parentId)
    now = datetime.now(timezone.utc)
    node = {
        "name": name,
        "title": title,
        "email": payload.email.strip(),
        "parentId": parent_id,
        "order": db.executiveChart.count_documents({"parentId": parent_id}),
        "createdAt": now,
        "updatedAt": now,
        "createdBy": current_user.get("_id"),
    }
    result = db.executiveChart.insert_one(node)
    node["_id"] = result.inserted_id
    return _serialize(node)


@router.put("/{node_id}")
def update_executive_node(node_id: str, payload: ExecutiveNodePayload, current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    parsed_id = _node_id(node_id)
    node = db.executiveChart.find_one({"_id": parsed_id})
    if not node:
        raise HTTPException(status_code=404, detail="Executive chart entry not found.")
    name = payload.name.strip()
    title = payload.title.strip()
    if not name or not title:
        raise HTTPException(status_code=400, detail="Enter a name and role title.")
    parent_id = _parent_id(payload.parentId)
    if parent_id == str(parsed_id):
        raise HTTPException(status_code=400, detail="An entry cannot report to itself.")

    ancestor_id = parent_id
    visited = set()
    while ancestor_id and ancestor_id not in visited:
        if ancestor_id == str(parsed_id):
            raise HTTPException(status_code=400, detail="This change would create a reporting loop.")
        visited.add(ancestor_id)
        ancestor = db.executiveChart.find_one({"_id": ObjectId(ancestor_id)}, {"parentId": 1})
        ancestor_id = str(ancestor.get("parentId")) if ancestor and ancestor.get("parentId") else None

    db.executiveChart.update_one(
        {"_id": parsed_id},
        {"$set": {
            "name": name,
            "title": title,
            "email": payload.email.strip(),
            "parentId": parent_id,
            "updatedAt": datetime.now(timezone.utc),
        }},
    )
    return _serialize(db.executiveChart.find_one({"_id": parsed_id}))


@router.delete("/{node_id}")
def delete_executive_node(node_id: str, current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    parsed_id = _node_id(node_id)
    node = db.executiveChart.find_one({"_id": parsed_id})
    if not node:
        raise HTTPException(status_code=404, detail="Executive chart entry not found.")
    result = db.executiveChart.update_many(
        {"parentId": str(parsed_id)},
        {"$set": {"parentId": node.get("parentId"), "updatedAt": datetime.now(timezone.utc)}},
    )
    db.executiveChart.delete_one({"_id": parsed_id})
    return {"id": str(parsed_id), "reparentedCount": result.modified_count}
