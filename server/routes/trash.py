import os
from datetime import datetime, timezone
from pathlib import Path

import gridfs
from fastapi import APIRouter, Body, Depends, HTTPException
from bson import ObjectId
from bson.errors import InvalidId

from middleware.auth import get_current_user
from utils.db import db
from utils.trash import restore_trash_item, serialize_trash

router = APIRouter(prefix="/api/trash", tags=["trash"])

CATEGORIES = {"Leads", "Finance", "Documents", "Appointments", "Branches", "Users", "Immigration Cases", "EOI"}


def _require_ceo(user):
    if user.get("role") != "CEO" and not user.get("accessRoleId"):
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
    collection_name = item.get("originalCollection")
    record = item.get("recordData") or {}
    related = item.get("relatedData") or {}

    if collection_name == "documents":
        grid_file_id = record.get("gridFsId")
        if grid_file_id:
            try:
                gridfs.GridFS(db).delete(grid_file_id)
            except gridfs.errors.NoFile:
                pass

        stored_path = record.get("storedPath")
        if stored_path:
            upload_dir = Path("/tmp/uploads" if os.environ.get("VERCEL") else Path(__file__).resolve().parents[2] / "public" / "uploads").resolve()
            file_path = (upload_dir / str(stored_path)).resolve()
            if upload_dir not in file_path.parents:
                raise HTTPException(status_code=400, detail="Invalid archived document path")
            if file_path.is_file():
                file_path.unlink()

    if collection_name not in {"eoiRecords", "eoiTracking", "eoiTrackingAlerts"} and not any(
        name in {"eoiRecords", "eoiTracking", "eoiTrackingAlerts"} for name in related
    ):
        return

    documents = {collection_name: [record]}
    for name, items in related.items():
        documents.setdefault(name, []).extend(items)
    file_ids = []
    for name, items in documents.items():
        if name == "eoiTracking":
            file_ids.extend(evidence.get("id") for row in items for evidence in (row.get("evidence") or []))
        elif name == "eoiRecords":
            for row in items:
                file_ids.append(row.get("gridFsId"))
                file_ids.append((row.get("pointsPdf") or {}).get("gridFsId"))
    for file_id in filter(None, file_ids):
        try:
            gridfs.GridFS(db).delete(file_id if isinstance(file_id, ObjectId) else ObjectId(str(file_id)))
        except (gridfs.errors.NoFile, InvalidId, TypeError, ValueError, KeyError):
            pass


def _permanently_delete_trash_items(items):
    deleted_count = 0
    failures = 0
    for item in items:
        try:
            # Older Trash entries may have left their lead in the live
            # collection. Keep that record recoverable, but mark it deleted
            # before purging the Trash item so it cannot block a new lead.
            if item.get("originalCollection") == "leads" and item.get("originalId") is not None:
                original_id = item["originalId"]
                possible_ids = [original_id, str(original_id)]
                try:
                    possible_ids.append(ObjectId(str(original_id)))
                except (InvalidId, TypeError, ValueError):
                    pass
                db.leads.update_many(
                    {"_id": {"$in": possible_ids}},
                    {"$set": {"isDeleted": True, "deletedAt": datetime.now(timezone.utc)}},
                )
            _delete_archived_document_file(item)
            result = db.trash.delete_one({"_id": item["_id"]})
            deleted_count += result.deleted_count
        except Exception:
            failures += 1
    if failures:
        raise HTTPException(
            status_code=500,
            detail=f"Permanently deleted {deleted_count} item(s), but {failures} could not be deleted. Refresh Trash to review the remaining items.",
        )
    return deleted_count


@router.delete("")
def permanently_empty_trash(current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    items = list(db.trash.find({}))
    if not items:
        return {"message": "Trash is already empty", "deletedCount": 0}

    deleted_count = _permanently_delete_trash_items(items)
    return {"message": "Trash emptied", "deletedCount": deleted_count}


@router.delete("/bulk")
def permanently_delete_selected_trash_items(payload: dict = Body(...), current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    item_ids = payload.get("itemIds")
    if not isinstance(item_ids, list) or not item_ids:
        raise HTTPException(status_code=400, detail="Select at least one Trash item")

    object_ids = []
    for item_id in dict.fromkeys(str(value) for value in item_ids):
        if not ObjectId.is_valid(item_id):
            raise HTTPException(status_code=400, detail="One or more selected Trash IDs are invalid")
        object_ids.append(ObjectId(item_id))

    items = list(db.trash.find({"_id": {"$in": object_ids}}))
    deleted_count = _permanently_delete_trash_items(items) if items else 0
    return {"message": "Selected Trash items permanently deleted", "deletedCount": deleted_count}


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

    deleted_count = _permanently_delete_trash_items([item])
    return {"message": "Item permanently deleted", "deletedCount": deleted_count}
