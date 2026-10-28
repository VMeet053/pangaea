from fastapi import APIRouter, Depends, HTTPException
from bson import ObjectId

from middleware.auth import get_current_user
from utils.db import db
from utils.trash import restore_trash_item, serialize_trash

router = APIRouter(prefix="/api/trash", tags=["trash"])

CATEGORIES = {"Leads", "Finance", "Documents", "Appointments", "Branches", "Users", "Immigration Cases"}


def _require_ceo(user):
    if user.get("role") != "CEO":
        raise HTTPException(status_code=403, detail="Only the CEO can access Trash")


@router.get("")
def list_trash(category: str = "All", current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    query = {} if category == "All" else {"category": category}
    if category != "All" and category not in CATEGORIES:
        raise HTTPException(status_code=400, detail="Unknown Trash category")
    return [serialize_trash({
        "_id": item["_id"],
        "category": item.get("category", "Other"),
        "recordType": item.get("recordType", "Record"),
        "label": item.get("label", "Deleted item"),
        "deletedAt": item.get("deletedAt"),
        "deletedByName": item.get("deletedByName", "Unknown user"),
        "recordData": item.get("recordData", {}),
    }) for item in db.trash.find(query).sort("deletedAt", -1)]


@router.post("/{item_id}/restore")
def restore_item(item_id: str, current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    try:
        oid = ObjectId(item_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid Trash item ID")
    item = db.trash.find_one({"_id": oid})
    if not item:
        raise HTTPException(status_code=404, detail="Trash item not found")
    restore_trash_item(item)
    return {"message": "Item restored successfully"}
