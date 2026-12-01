from datetime import datetime, timezone

from bson import ObjectId
from fastapi import HTTPException

from utils.db import db


RESTORABLE_COLLECTIONS = {
    "leads", "invoices", "documents", "appointments", "branches", "users", "immigration_cases",
}
RESTORABLE_RELATED_COLLECTIONS = {"invoiceLines"}


def archive_record(collection_name, record, category, record_type, deleted_by, label, related_data=None):
    """Move a record out of its live collection into Trash, retaining its original ID and data."""
    if collection_name not in RESTORABLE_COLLECTIONS:
        raise ValueError(f"Unsupported trash collection: {collection_name}")
    item = {
        "originalCollection": collection_name,
        "originalId": record["_id"],
        "recordData": record,
        "relatedData": related_data or {},
        "category": category,
        "recordType": record_type,
        "label": str(label or record.get("_id")),
        "deletedAt": datetime.now(timezone.utc),
        "deletedBy": deleted_by.get("_id"),
        "deletedByName": deleted_by.get("name") or deleted_by.get("email") or "Unknown user",
    }
    inserted = db.trash.insert_one(item)
    try:
        result = db[collection_name].delete_one({"_id": record["_id"]})
        if result.deleted_count != 1:
            raise RuntimeError("The record was not removed from its live collection")
    except Exception:
        db.trash.delete_one({"_id": inserted.inserted_id})
        raise
    return str(inserted.inserted_id)


def restore_trash_item(item):
    """Restore the original record and its supported related records from Trash."""
    collection_name = item.get("originalCollection")
    if collection_name not in RESTORABLE_COLLECTIONS:
        raise HTTPException(status_code=400, detail="This item type cannot be restored")

    record = item.get("recordData") or {}
    if not record.get("_id"):
        raise HTTPException(status_code=400, detail="Trash item is missing its original record")
    target = db[collection_name]
    if target.find_one({"_id": record["_id"]}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="A record with this ID already exists")

    related = item.get("relatedData") or {}
    to_insert = []
    for related_name, documents in related.items():
        if related_name not in RESTORABLE_RELATED_COLLECTIONS:
            raise HTTPException(status_code=400, detail="Trash item contains unsupported related data")
        collection = db[related_name]
        for document in documents or []:
            if collection.find_one({"_id": document["_id"]}, {"_id": 1}):
                raise HTTPException(status_code=409, detail="Related data already exists; restoration was stopped")
            to_insert.append((collection, document))

    inserted_related = []
    inserted_primary = False
    try:
        target.insert_one(record)
        inserted_primary = True
        for collection, document in to_insert:
            collection.insert_one(document)
            inserted_related.append((collection, document["_id"]))
        db.trash.delete_one({"_id": item["_id"]})
    except Exception as error:
        for collection, related_id in inserted_related:
            collection.delete_one({"_id": related_id})
        if inserted_primary:
            target.delete_one({"_id": record["_id"]})
        if isinstance(error, HTTPException):
            raise
        raise HTTPException(status_code=500, detail="Could not restore this item. It remains in Trash.")


def serialize_trash(value):
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, dict):
        return {str(key): serialize_trash(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [serialize_trash(item) for item in value]
    return value
