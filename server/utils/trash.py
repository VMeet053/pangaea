from datetime import datetime, timezone

import gridfs
from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException

from utils.db import db


RESTORABLE_COLLECTIONS = {
    "leads", "invoices", "documents", "appointments", "branches", "users", "immigration_cases",
    "eoiRecords", "eoiTracking", "eoiTrackingAlerts",
}
RESTORABLE_RELATED_COLLECTIONS = {
    "invoiceLines", "payments", "eoiRecords", "eoiTracking", "eoiTrackingAlerts", "eoiNotificationLog", "eoiCalculationHistory",
}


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
    if collection_name == "eoiTrackingAlerts":
        eoi_id = record.get("eoiId")
        eoi_ids = [eoi_id, str(eoi_id)] if eoi_id else []
        if not eoi_ids or not db.eoiTracking.find_one({"_id": {"$in": eoi_ids}}, {"_id": 1}):
            raise HTTPException(status_code=400, detail="Restore the linked EOI record before restoring this alert")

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


def _archive_bundle(primary_collection, primary_record, related_data, deleted_by, label, record_type):
    item = {
        "originalCollection": primary_collection,
        "originalId": primary_record["_id"],
        "recordData": primary_record,
        "relatedData": related_data,
        "category": "EOI",
        "recordType": record_type,
        "label": str(label or primary_record.get("_id")),
        "deletedAt": datetime.now(timezone.utc),
        "deletedBy": deleted_by.get("_id"),
        "deletedByName": deleted_by.get("name") or deleted_by.get("email") or "Unknown user",
    }
    inserted = db.trash.insert_one(item)
    documents_by_collection = {primary_collection: [primary_record]}
    for collection_name, documents in related_data.items():
        documents_by_collection.setdefault(collection_name, []).extend(documents)
    removed = []
    try:
        for collection_name, documents in documents_by_collection.items():
            if not documents:
                continue
            ids = [document["_id"] for document in documents]
            result = db[collection_name].delete_many({"_id": {"$in": ids}})
            removed.extend((collection_name, document) for document in documents)
            if result.deleted_count != len(ids):
                raise RuntimeError(f"Could not move all {collection_name} records to Trash")
    except Exception:
        for collection_name, document in removed:
            if not db[collection_name].find_one({"_id": document["_id"]}, {"_id": 1}):
                db[collection_name].insert_one(document)
        db.trash.delete_one({"_id": inserted.inserted_id})
        raise
    return str(inserted.inserted_id)


def archive_eoi_record(record, collection_name, deleted_by):
    """Move an EOI and all linked source, alert, log and calculation data to Trash."""
    if collection_name not in {"eoiRecords", "eoiTracking"}:
        raise ValueError(f"Unsupported EOI collection: {collection_name}")

    source_pdf = record if collection_name == "eoiRecords" else None
    source_pdf_id = record.get("_id") if collection_name == "eoiRecords" else record.get("sourcePdfId")
    if source_pdf_id and source_pdf is None:
        try:
            source_pdf = db.eoiRecords.find_one({"_id": ObjectId(str(source_pdf_id))})
        except (InvalidId, TypeError, ValueError):
            source_pdf = None

    tracking_records = []
    if source_pdf:
        source_ids = [source_pdf["_id"], str(source_pdf["_id"])]
        tracking_records = list(db.eoiTracking.find({"sourcePdfId": {"$in": source_ids}}))
    elif collection_name == "eoiTracking":
        tracking_records = [record]

    if collection_name == "eoiTracking" and all(item["_id"] != record["_id"] for item in tracking_records):
        tracking_records.insert(0, record)

    if tracking_records:
        primary_record = record if collection_name == "eoiTracking" else tracking_records[0]
        primary_collection = "eoiTracking"
        related_data = {}
        other_tracking = [item for item in tracking_records if item["_id"] != primary_record["_id"]]
        if other_tracking:
            related_data["eoiTracking"] = other_tracking
        if source_pdf:
            related_data["eoiRecords"] = [source_pdf]
        label = f"{primary_record.get('clientName') or 'EOI'} · {primary_record.get('eoiNumber') or 'EOI record'}"
        record_type = "EOI Record"
    elif source_pdf:
        primary_record = source_pdf
        primary_collection = "eoiRecords"
        related_data = {}
        label = source_pdf.get("fileName") or "EOI PDF"
        record_type = "EOI PDF"
    else:
        raise HTTPException(status_code=404, detail="EOI record not found")

    tracking_ids = [item["_id"] for item in tracking_records]
    tracking_id_values = tracking_ids + [str(item_id) for item_id in tracking_ids]
    alerts = list(db.eoiTrackingAlerts.find({"eoiId": {"$in": tracking_id_values}})) if tracking_ids else []
    alert_ids = [item["_id"] for item in alerts]
    alert_id_values = alert_ids + [str(item_id) for item_id in alert_ids]
    notification_query = {"$or": []}
    history_clauses = []
    if tracking_id_values:
        notification_query["$or"].append({"eoiId": {"$in": tracking_id_values}})
        history_clauses.append({"eoiId": {"$in": tracking_id_values}})
    if alert_id_values:
        notification_query["$or"].append({"alertId": {"$in": alert_id_values}})
    if source_pdf:
        source_ids = [source_pdf["_id"], str(source_pdf["_id"])]
        history_clauses.append({"sourcePdfId": {"$in": source_ids}})

    if alerts:
        related_data["eoiTrackingAlerts"] = alerts
    if notification_query["$or"]:
        related_data["eoiNotificationLog"] = list(db.eoiNotificationLog.find(notification_query))
    if history_clauses:
        related_data["eoiCalculationHistory"] = list(db.eoiCalculationHistory.find({"$or": history_clauses}))

    return _archive_bundle(primary_collection, primary_record, related_data, deleted_by, label, record_type)


def archive_eoi_alert(alert, deleted_by):
    """Move one EOI alert and its delivery log to Trash."""
    alert_ids = [alert["_id"], str(alert["_id"])]
    related_data = {"eoiNotificationLog": list(db.eoiNotificationLog.find({"alertId": {"$in": alert_ids}}))}
    label = f"{alert.get('clientName') or 'EOI'} · {alert.get('title') or 'Alert'}"
    return _archive_bundle("eoiTrackingAlerts", alert, related_data, deleted_by, label, "EOI Alert")


def serialize_trash(value):
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, dict):
        return {str(key): serialize_trash(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [serialize_trash(item) for item in value]
    return value
