"""Shared duplicate checks for SkillSelect EOI numbers."""
import re


def normalize_eoi_number(value):
    return re.sub(r"[\s-]+", "", str(value or "")).casefold()


def _eoi_number_pattern(normalized):
    return r"^\s*" + r"[\s-]*".join(re.escape(char) for char in normalized) + r"[\s-]*$"


def find_tracking_duplicate(db, eoi_number, exclude_id=None, exclude_source_pdf_id=None):
    normalized = normalize_eoi_number(eoi_number)
    if not normalized:
        return None
    query = {"eoiNumber": {"$regex": _eoi_number_pattern(normalized), "$options": "i"}}
    if exclude_id:
        query["_id"] = {"$ne": exclude_id}
    if exclude_source_pdf_id:
        query["sourcePdfId"] = {"$ne": exclude_source_pdf_id}
    return db.eoiTracking.find_one(query)


def find_pdf_duplicate(db, eoi_number, number_from_record, exclude_id=None):
    normalized = normalize_eoi_number(eoi_number)
    if not normalized:
        return None
    query = {"_id": {"$ne": exclude_id}} if exclude_id else {}
    records = db.eoiRecords.find(query, {"_id": 1, "fields": 1, "formFields": 1, "fullText": 1, "pages": 1})
    for record in records:
        if normalize_eoi_number(number_from_record(record, record.get("fields") or [])) == normalized:
            return record
    return None
