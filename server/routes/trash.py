import os
from pathlib import Path

import gridfs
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


def _delete_archived_document_file(item):
    if item.get("originalCollection") != "documents":
        return

    record = item.get("recordData") or {}
    grid_file_id = record.get("gridFsId")
    if grid_file_id:
        try:
            gridfs.GridFS(db).delete(grid_file_id)
        except gridfs.errors.NoFile:
            pass

    stored_path = record.get("storedPath")
    if not stored_path:
        return

    upload_dir = Path("/tmp/uploads" if os.environ.get("VERCEL") else Path(__file__).resolve().parents[2] / "public" / "uploads").resolve()
    file_path = (upload_dir / str(stored_path)).resolve()
    if upload_dir not in file_path.parents:
        raise HTTPException(status_code=400, detail="Invalid archived document path")
    if file_path.is_file():
        file_path.unlink()


@router.delete("")
def permanently_empty_trash(current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    items = list(db.trash.find({}))
    if not items:
        return {"message": "Trash is already empty", "deletedCount": 0}

    deleted_count = 0
    failures = []
    for item in items:
        try:
            _delete_archived_document_file(item)
            result = db.trash.delete_one({"_id": item["_id"]})
            deleted_count += result.deleted_count
        except Exception:
            failures.append(item.get("label") or str(item.get("_id")))

    if failures:
        raise HTTPException(
            status_code=500,
            detail=f"Permanently deleted {deleted_count} item(s), but {len(failures)} could not be deleted. Refresh Trash to review the remaining items.",
        )
    return {"message": "Trash emptied", "deletedCount": deleted_count}


@router.delete("/{item_id}")
def permanently_delete_item(item_id: str, current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    try:
        oid = ObjectId(item_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid Trash item ID")

    item = db.trash.find_one({"_id": oid})
    if not item:
        raise HTTPException(status_code=404, detail="Trash item not found")

    _delete_archived_document_file(item)
    db.trash.delete_one({"_id": oid})
    return {"message": "Item permanently deleted"}
