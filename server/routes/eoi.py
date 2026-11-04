import json
import re
from datetime import date, datetime, timezone
from io import BytesIO
from urllib.parse import quote

import gridfs
from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from pypdf import PdfReader

from middleware.auth import get_current_user
from utils.db import db
from utils.eoi_duplicates import find_pdf_duplicate, find_tracking_duplicate


router = APIRouter(prefix="/api/eoi", tags=["eoi"])
MAX_PDF_SIZE = 20 * 1024 * 1024
MAX_PDF_PAGES = 100
MAX_STORED_TEXT_BYTES = 2_000_000
MAX_FIELDS_JSON_SIZE = 2_000_000
CURRENT_EXTRACT_VERSION = 4
CURRENT_POINTS_PDF_EXTRACT_VERSION = 5


class EoiField(BaseModel):
    id: str | None = None
    label: str = Field(min_length=1, max_length=200)
    value: str = Field(max_length=20_000)
    page: int | None = None


class EoiRecordUpdate(BaseModel):
    fields: list[EoiField] = Field(max_length=1000)


class EoiValidityDates(BaseModel):
    skillsAssessmentDate: str = ""
    naatiDate: str = ""


def _check_access(current_user):
    if current_user.get("role") not in {"CEO", "DIRECTOR", "BRANCH_ADMIN", "ADMIN"}:
        raise HTTPException(status_code=403, detail="EOI access required")


def _record_scope(current_user):
    _check_access(current_user)
    # CEO and Directors share the full EOI workspace; general CRM data remains scoped separately.
    if current_user.get("role") in {"CEO", "DIRECTOR"}:
        return {}
    if current_user.get("branchId"):
        return {"branchId": str(current_user["branchId"])}
    if current_user.get("country"):
        return {"country": current_user["country"]}
    return {"createdBy": str(current_user["_id"])}


def _record_fields(fields):
    return [field.model_dump() if isinstance(field, EoiField) else field for field in fields]


def _field_value(fields, labels):
    normalized_labels = {label.casefold() for label in labels}
    for field in fields:
        if (field.get("label") or "").strip().casefold() in normalized_labels and (field.get("value") or "").strip():
            return str(field["value"]).strip()
    return ""


def _eoi_number(record, fields):
    number = _field_value(fields, {"eoi id", "eoi number", "expression of interest id"})
    if number:
        return number
    full_text = record.get("fullText") or "\n".join(page.get("text") or "" for page in (record.get("pages") or []))
    # PDF extraction may place the label and value on adjacent lines or put table
    # columns out of order. Only accept an identifier-like token containing digits.
    labelled_id = re.search(
        r"(?:expression\s+of\s+interest\s+id|eoi\s+(?:id|number))\s*[:#]?\s*((?=[A-Z0-9-]{7,}(?:\s|$))(?=[A-Z0-9-]*\d)[A-Z0-9-]+)",
        full_text,
        re.IGNORECASE,
    )
    if labelled_id:
        return labelled_id.group(1)
    return _field_value(record.get("formFields") or [], {"eoi id", "eoi number", "expression of interest id"})


def _points_pdf_details(pages, form_fields):
    aliases = [
        ("Age", ("age",)),
        ("English", ("english language ability", "english")),
        ("Overseas employment", ("nominated occupation overseas", "occupation overseas within the last 10 years", "overseas within the last 10 years", "overseas employment")),
        ("Australian employment", ("nominated occupation in australia", "occupation in australia within the last 10 years", "in australia within the last 10 years", "australian employment")),
        ("Education", ("level of educational qualification attained", "educational qualification", "education qualification", "highest qualification", "qualification attained")),
        ("Specialist education", ("specialist education",)),
        ("Australian study", ("australian study",)),
        ("Regional study", ("regional study",)),
        ("Community language", ("community language",)),
        ("Professional Year", ("professional year",)),
        ("Partner", ("partner qualifications", "partner qualification", "partner skills", "partner points", "spouse skills")),
        ("Nomination / sponsorship", ("state nomination", "nomination points", "sponsorship")),
    ]

    def normalized(value):
        return re.sub(r"[^a-z0-9]+", " ", value.casefold()).strip()

    breakdown = []
    total_points = None
    all_text = "\n".join(page.get("text") or "" for page in pages)

    for page in pages:
        page_text = page.get("text") or ""
        flat_page = normalized(page_text)
        header = re.search(r"\bcriteria\b.{0,100}\bpoints\s+bracket\b", flat_page)
        if not header:
            continue
        table_text = flat_page[header.start():]
        footer_positions = [position for term in ("pdf generated", "eoi id", "age or years of experience which would then cause") if (position := table_text.find(term)) >= 0]
        if footer_positions:
            table_text = table_text[:min(footer_positions)]

        page_lines = [re.sub(r"\s+", " ", line).strip() for line in page_text.splitlines() if line.strip()]
        for index, line in enumerate(page_lines):
            total_row = re.match(r"^total\b(.*)$", line, re.IGNORECASE)
            if not total_row:
                continue
            values = re.findall(r"\b(\d{1,3})\b", total_row.group(1))
            if values:
                total_points = int(values[-1])
            else:
                for next_line in page_lines[index + 1:index + 3]:
                    number_row = re.fullmatch(r"\s*(\d{1,3})\s*", next_line)
                    if number_row:
                        total_points = int(number_row.group(1))
                        break
                    if next_line.strip():
                        break
            break
        if total_points is None:
            total_row = re.search(r"\btotal\b\D{0,20}(\d{1,3})\b", table_text, re.IGNORECASE)
            if total_row:
                total_points = int(total_row.group(1))

        hits = []
        for factor_index, (label, terms) in enumerate(aliases):
            starts = []
            for term in terms:
                match = re.search(rf"\b{re.escape(normalized(term))}\b", table_text)
                if match:
                    starts.append(match.start())
            if starts:
                hits.append((min(starts), factor_index, label))
        hits.sort()
        table_total = re.search(r"\btotal\b", table_text)

        for hit_index, (start, _, label) in enumerate(hits):
            end = hits[hit_index + 1][0] if hit_index + 1 < len(hits) else len(table_text)
            if table_total and table_total.start() >= start:
                end = min(end, table_total.start())
            segment = table_text[start:end]
            numbers = re.findall(r"\b(\d{1,3})\b", segment)
            if numbers:
                breakdown.append({"factor": label, "value": f"{numbers[-1]} points"})

    subclass = re.search(r"\b(?:subclass|visa subclass)\s*[:#-]?\s*(189|190|491)\b", all_text, re.IGNORECASE)
    if not breakdown:
        for field in form_fields:
            label = re.sub(r"[_*]+", " ", str(field.get("label") or "")).strip()
            value = str(field.get("value") or "").strip()
            if label and len(label) <= 100 and value and len(breakdown) < 100:
                breakdown.append({"factor": label, "value": value[:300]})

    return {
        "totalPoints": total_points,
        "subclass": subclass.group(1) if subclass else "",
        "breakdown": breakdown,
        "hasExtractedDetails": bool(breakdown or total_points is not None or subclass),
    }


def _serialize_record(record, include_details=False):
    fields = record.get("fields") or []
    given_name = _field_value(fields, {"given name", "given names", "first name"})
    family_name = _field_value(fields, {"family name", "surname", "last name"})
    applicant_name = _field_value(fields, {"applicant name", "full name", "name"})
    if not applicant_name:
        applicant_name = " ".join(value for value in [given_name, family_name] if value)

    result = {
        "_id": str(record["_id"]),
        "fileName": record.get("fileName") or "EOI.pdf",
        "pageCount": record.get("pageCount") or 0,
        "applicantName": applicant_name,
        "eoiNumber": _eoi_number(record, fields),
        "createdAt": record.get("createdAt").isoformat() if record.get("createdAt") else None,
        "createdByName": record.get("createdByName") or "Unknown",
        "manualValidityDates": record.get("manualValidityDates") or {"skillsAssessmentDate": "", "naatiDate": ""},
        "pdfUrl": f"/api/eoi/records/{record['_id']}/pdf",
    }
    points_pdf = record.get("pointsPdf") or {}
    if points_pdf:
        result["pointsPdf"] = {
            "fileName": points_pdf.get("fileName") or "EOI-Points.pdf",
            "pageCount": points_pdf.get("pageCount") or 0,
            "uploadedAt": points_pdf.get("uploadedAt").isoformat() if points_pdf.get("uploadedAt") else None,
            "uploadedByName": points_pdf.get("uploadedByName") or "Unknown",
            "details": points_pdf.get("details") or {},
            "pdfUrl": f"/api/eoi/records/{record['_id']}/points-pdf",
        }
    if include_details:
        result["fields"] = fields
        result["fullText"] = record.get("fullText") or ""
        result["pages"] = record.get("pages") or _restore_pages_from_text(record.get("fullText") or "")
        result["formFields"] = record.get("formFields") or []
        result["reparsed"] = bool(record.get("_reparsed"))
    return result


def _restore_pages_from_text(full_text):
    if not full_text:
        return []
    sections = re.split(r"\n\n(?=Page \d+\n)", full_text)
    pages = []
    for index, section in enumerate(sections, start=1):
        match = re.match(r"^Page (\d+)\n([\s\S]*)$", section)
        if match:
            pages.append({"page": int(match.group(1)), "text": match.group(2)})
        elif section.strip():
            pages.append({"page": index, "text": section.strip()})
    return pages


def _find_record(record_id, current_user):
    try:
        oid = ObjectId(record_id)
    except (InvalidId, TypeError, ValueError):
        raise HTTPException(status_code=404, detail="EOI record not found")
    record = db.eoiRecords.find_one({"_id": oid, **_record_scope(current_user)})
    if not record:
        raise HTTPException(status_code=404, detail="EOI record not found")
    return record


def _reload_legacy_record(record):
    if record.get("extractVersion", 0) >= CURRENT_EXTRACT_VERSION:
        return record
    try:
        contents = gridfs.GridFS(db).get(record["gridFsId"]).read()
        pages, pdf_fields = _read_pdf(contents, record.get("fileName") or "EOI.pdf")
    except (KeyError, gridfs.errors.NoFile, HTTPException):
        return record

    full_text = "\n\n".join(f"Page {page['page']}\n{page['text']}" for page in pages)
    db.eoiRecords.update_one(
        {"_id": record["_id"]},
        {"$set": {"pages": pages, "formFields": pdf_fields, "pageCount": len(pages), "fullText": full_text}},
    )
    record.update({"pages": pages, "formFields": pdf_fields, "pageCount": len(pages), "fullText": full_text, "_reparsed": True})
    return record


def _read_pdf(contents, filename):
    if not (filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a PDF file.")
    if len(contents) > MAX_PDF_SIZE:
        raise HTTPException(status_code=413, detail="PDF is too large. Maximum size is 20 MB.")
    if b"%PDF-" not in contents[:1024]:
        raise HTTPException(status_code=400, detail="This file does not appear to be a valid PDF.")
    try:
        reader = PdfReader(BytesIO(contents), strict=False)
        if reader.is_encrypted:
            raise HTTPException(status_code=400, detail="This PDF is password protected. Please upload an unlocked copy.")
        if len(reader.pages) > MAX_PDF_PAGES:
            raise HTTPException(status_code=400, detail="This PDF has more than 100 pages. Please upload the EOI document by itself.")
        pages = [{"page": index + 1, "text": (page.extract_text() or "").strip()} for index, page in enumerate(reader.pages)]
        pdf_fields = []
        for name, field in (reader.get_fields() or {}).items():
            value = field.get("/V")
            if value is not None and str(value).strip() and str(value).strip() not in {"/Off", "/None"}:
                pdf_fields.append({"label": str(name), "value": str(value).strip()})
        return pages, pdf_fields
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Could not read this PDF. Please try another copy.") from exc


@router.post("/extract")
async def extract_eoi_pdf(file: UploadFile = File(...), current_user=Depends(get_current_user)):
    _check_access(current_user)
    filename = file.filename or "EOI.pdf"
    contents = await file.read(MAX_PDF_SIZE + 1)
    pages, pdf_fields = _read_pdf(contents, filename)
    extracted_text = "\n".join(page["text"] for page in pages).strip()
    if not extracted_text and not pdf_fields:
        return {
            "fileName": filename,
            "pageCount": len(pages),
            "pages": pages,
            "formFields": [],
            "pagesWithoutText": [page["page"] for page in pages],
            "requiresOcr": True,
        }
    return {
        "fileName": filename,
        "pageCount": len(pages),
        "pages": pages,
        "formFields": pdf_fields,
        "pagesWithoutText": [page["page"] for page in pages if not page["text"]],
        "requiresOcr": False,
    }


@router.get("/records")
def list_eoi_records(page: int = 1, page_size: int = 10, current_user=Depends(get_current_user)):
    scope = _record_scope(current_user)
    page_size = min(50, max(1, page_size))
    total = db.eoiRecords.count_documents(scope)
    total_pages = max(1, (total + page_size - 1) // page_size)
    page = min(max(1, page), total_pages)
    records = db.eoiRecords.find(scope).sort("createdAt", -1).skip((page - 1) * page_size).limit(page_size)
    return {
        "items": [_serialize_record(record) for record in records],
        "total": total,
        "page": page,
        "pageSize": page_size,
        "totalPages": total_pages,
    }


@router.post("/records")
async def save_eoi_record(
    file: UploadFile = File(...),
    fields: str = Form("[]"),
    page_count: int = Form(0),
    current_user=Depends(get_current_user),
):
    scope = _record_scope(current_user)
    contents = await file.read(MAX_PDF_SIZE + 1)
    pages, pdf_fields = _read_pdf(contents, file.filename or "EOI.pdf")
    canonical_text = "\n\n".join(f"Page {page['page']}\n{page['text']}" for page in pages)
    if len(canonical_text.encode("utf-8")) > MAX_STORED_TEXT_BYTES:
        raise HTTPException(status_code=413, detail="Extracted PDF text is too large to save.")
    if len(fields.encode("utf-8")) > MAX_FIELDS_JSON_SIZE:
        raise HTTPException(status_code=413, detail="Extracted EOI fields are too large to save.")
    try:
        parsed_fields = json.loads(fields)
        if not isinstance(parsed_fields, list):
            raise ValueError("Fields must be a list")
        safe_fields = [field.model_dump() for field in [EoiField(**item) for item in parsed_fields]]
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=400, detail="The extracted EOI fields are invalid.") from exc
    if not 0 <= page_count <= MAX_PDF_PAGES:
        raise HTTPException(status_code=400, detail="Invalid PDF page count.")

    candidate = {"fields": safe_fields, "formFields": pdf_fields, "fullText": canonical_text, "pages": pages}
    eoi_number = _eoi_number(candidate, safe_fields)
    if eoi_number and (find_tracking_duplicate(db, eoi_number) or find_pdf_duplicate(db, eoi_number, _eoi_number)):
        raise HTTPException(status_code=409, detail="This EOI ID is already saved. Open the existing EOI instead of uploading a duplicate.")

    file_name = file.filename or "EOI.pdf"
    now = datetime.now(timezone.utc)
    gridfs_store = gridfs.GridFS(db)
    grid_file_id = gridfs_store.put(contents, filename=file_name, content_type="application/pdf")
    record = {
        "fileName": file_name,
        "gridFsId": grid_file_id,
        "pageCount": len(pages),
        "pages": pages,
        "formFields": pdf_fields,
        "fields": safe_fields,
        "fullText": canonical_text,
        "extractVersion": CURRENT_EXTRACT_VERSION,
        "createdAt": now,
        "updatedAt": now,
        "createdBy": str(current_user["_id"]),
        "createdByName": current_user.get("name") or current_user.get("email") or "Unknown",
        "branchId": str(current_user["branchId"]) if current_user.get("branchId") else None,
        "country": current_user.get("country"),
    }
    try:
        result = db.eoiRecords.insert_one(record)
    except Exception:
        try:
            gridfs_store.delete(grid_file_id)
        except Exception:
            pass
        raise
    record["_id"] = result.inserted_id
    return _serialize_record(record, include_details=True)


@router.get("/records/{record_id}")
def get_eoi_record(record_id: str, current_user=Depends(get_current_user)):
    record = _reload_legacy_record(_find_record(record_id, current_user))
    return _serialize_record(record, include_details=True)


def _delete_gridfs_file(file_id):
    if not file_id:
        return
    try:
        gridfs.GridFS(db).delete(file_id if isinstance(file_id, ObjectId) else ObjectId(str(file_id)))
    except (gridfs.errors.NoFile, InvalidId, TypeError, ValueError, KeyError):
        pass


@router.delete("/records/{record_id}")
def delete_eoi_record(record_id: str, current_user=Depends(get_current_user)):
    record = _find_record(record_id, current_user)
    source_pdf_ids = [record["_id"], str(record["_id"])]
    tracking_records = list(db.eoiTracking.find({"sourcePdfId": {"$in": source_pdf_ids}}))
    tracking_ids = [item["_id"] for item in tracking_records]
    tracking_id_values = tracking_ids + [str(item_id) for item_id in tracking_ids]
    linked_alerts = list(db.eoiTrackingAlerts.find({"eoiId": {"$in": tracking_id_values}}, {"_id": 1})) if tracking_ids else []
    alert_ids = [item["_id"] for item in linked_alerts]
    alert_id_values = alert_ids + [str(item_id) for item_id in alert_ids]

    for tracking_record in tracking_records:
        for evidence in tracking_record.get("evidence") or []:
            _delete_gridfs_file(evidence.get("id"))

    if tracking_ids:
        db.eoiNotificationLog.delete_many({"$or": [
            {"eoiId": {"$in": tracking_id_values}},
            {"alertId": {"$in": alert_id_values}},
        ]})
        db.eoiTrackingAlerts.delete_many({"eoiId": {"$in": tracking_id_values}})
        db.eoiTracking.delete_many({"_id": {"$in": tracking_ids}})

    db.eoiCalculationHistory.delete_many({"$or": [
        {"sourcePdfId": {"$in": source_pdf_ids}},
        {"eoiId": {"$in": tracking_id_values}},
    ]})
    db.eoiRecords.delete_one({"_id": record["_id"]})
    _delete_gridfs_file(record.get("gridFsId"))
    points_pdf = record.get("pointsPdf") or {}
    if points_pdf.get("gridFsId"):
        _delete_gridfs_file(points_pdf["gridFsId"])
    return {"message": "EOI record deleted"}


@router.put("/records/{record_id}")
def update_eoi_record(record_id: str, update: EoiRecordUpdate, current_user=Depends(get_current_user)):
    record = _find_record(record_id, current_user)
    fields = _record_fields(update.fields)
    if len(json.dumps(fields, ensure_ascii=False).encode("utf-8")) > MAX_FIELDS_JSON_SIZE:
        raise HTTPException(status_code=413, detail="EOI fields are too large to save.")
    candidate = {**record, "fields": fields}
    eoi_number = _eoi_number(candidate, fields)
    if eoi_number and (
        find_tracking_duplicate(db, eoi_number, exclude_source_pdf_id=record["_id"])
        or find_pdf_duplicate(db, eoi_number, _eoi_number, exclude_id=record["_id"])
    ):
        raise HTTPException(status_code=409, detail="This EOI ID is already saved on another record.")
    db.eoiRecords.update_one(
        {"_id": record["_id"]},
        {"$set": {"fields": fields, "extractVersion": CURRENT_EXTRACT_VERSION, "updatedAt": datetime.now(timezone.utc)}},
    )
    record["fields"] = fields
    return _serialize_record(record, include_details=True)


@router.patch("/records/{record_id}/validity-dates")
def update_eoi_validity_dates(record_id: str, payload: EoiValidityDates, current_user=Depends(get_current_user)):
    record = _find_record(record_id, current_user)
    validity_dates = {}
    for key, label in (("skillsAssessmentDate", "Skills assessment date"), ("naatiDate", "NAATI date")):
        value = str(getattr(payload, key) or "").strip()
        if not value:
            validity_dates[key] = ""
            continue
        try:
            validity_dates[key] = date.fromisoformat(value).isoformat()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=f"Enter a valid {label}.") from exc
    # Keep the PDF content timestamp unchanged; EOI Tracking compares manual dates separately.
    db.eoiRecords.update_one({"_id": record["_id"]}, {"$set": {"manualValidityDates": validity_dates, "manualValidityDatesUpdatedAt": datetime.now(timezone.utc)}})
    record["manualValidityDates"] = validity_dates
    return _serialize_record(record)


@router.get("/records/{record_id}/pdf")
def get_eoi_pdf(record_id: str, current_user=Depends(get_current_user)):
    record = _find_record(record_id, current_user)
    try:
        contents = gridfs.GridFS(db).get(record["gridFsId"]).read()
    except (gridfs.errors.NoFile, KeyError):
        raise HTTPException(status_code=404, detail="Original EOI PDF is no longer available.")
    return Response(content=contents, media_type="application/pdf", headers={"Content-Disposition": "inline; filename=\"EOI.pdf\""})


@router.post("/records/{record_id}/points-pdf")
async def upload_eoi_points_pdf(record_id: str, file: UploadFile = File(...), current_user=Depends(get_current_user)):
    record = _find_record(record_id, current_user)
    filename = file.filename or "EOI-Points.pdf"
    contents = await file.read(MAX_PDF_SIZE + 1)
    pages, form_fields = _read_pdf(contents, filename)
    store = gridfs.GridFS(db)
    grid_file_id = store.put(contents, filename=filename, content_type="application/pdf")
    now = datetime.now(timezone.utc)
    points_pdf = {
        "gridFsId": grid_file_id,
        "fileName": filename,
        "pageCount": len(pages),
        "details": _points_pdf_details(pages, form_fields),
        "detailsVersion": CURRENT_POINTS_PDF_EXTRACT_VERSION,
        "uploadedAt": now,
        "uploadedBy": str(current_user["_id"]),
        "uploadedByName": current_user.get("name") or current_user.get("email") or "Unknown",
    }
    try:
        db.eoiRecords.update_one({"_id": record["_id"]}, {"$set": {"pointsPdf": points_pdf, "updatedAt": now}})
    except Exception:
        store.delete(grid_file_id)
        raise
    old_id = (record.get("pointsPdf") or {}).get("gridFsId")
    if old_id:
        try:
            store.delete(old_id)
        except gridfs.errors.NoFile:
            pass
    record["pointsPdf"] = points_pdf
    return _serialize_record(record)


@router.get("/records/{record_id}/points-pdf")
def get_eoi_points_pdf(record_id: str, current_user=Depends(get_current_user)):
    record = _find_record(record_id, current_user)
    points_pdf = record.get("pointsPdf") or {}
    if not points_pdf.get("gridFsId"):
        raise HTTPException(status_code=404, detail="No EOI Points PDF is uploaded for this applicant.")
    try:
        contents = gridfs.GridFS(db).get(points_pdf["gridFsId"]).read()
    except gridfs.errors.NoFile:
        raise HTTPException(status_code=404, detail="The EOI Points PDF is no longer available.")
    filename = points_pdf.get("fileName") or "EOI-Points.pdf"
    return Response(contents, media_type="application/pdf", headers={"Content-Disposition": f"inline; filename*=UTF-8''{quote(filename)}"})
