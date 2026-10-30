import io
import os
import re
import gridfs
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pypdf import PdfReader

from middleware.auth import get_current_user
from utils.db import db

router = APIRouter(prefix="/api/eoi", tags=["EOI PDFs"])
MAX_PDF_SIZE = 10 * 1024 * 1024
PDF_TYPES = {"EOI": "EOI PDF", "POINTS": "EOI Points PDF"}


def _serialize_record(record):
    return {
        "_id": str(record["_id"]),
        "applicantName": record.get("applicantName", ""),
        "files": [{key: (str(value) if isinstance(value, ObjectId) else value)
                   for key, value in item.items() if key != "gridFsId"} | {"_id": str(item["_id"])}
                  for item in record.get("files", [])],
        "uploadedBy": record.get("uploadedByName", ""),
        "createdAt": record.get("createdAt"),
    }


POINT_LABELS = [
    ("Age", ("age",)),
    ("English", ("english", "language ability", "proficient english")),
    ("Skilled employment — overseas", ("overseas employment", "employment outside australia", "skilled employment overseas")),
    ("Skilled employment — Australia", ("australian employment", "employment in australia", "skilled employment australia")),
    ("Education", ("educational qualification", "education qualification", "highest qualification")),
    ("Specialist education", ("specialist education",)),
    ("Australian study", ("australian study",)),
    ("Regional study", ("regional study",)),
    ("Community language", ("community language",)),
    ("Professional Year", ("professional year",)),
    ("Partner skills", ("partner skills", "partner points", "spouse skills")),
    ("Nomination / sponsorship", ("state nomination", "family sponsorship", "nomination points", "sponsorship")),
]


def _extract_points_details(text):
    lines = [re.sub(r"\s+", " ", line).strip(" \t:|-") for line in text.splitlines()]
    lines = [line for line in lines if line]
    details = []
    for label, aliases in POINT_LABELS:
        for index, line in enumerate(lines):
            if any(re.search(rf"\b{re.escape(alias)}\b", line, re.IGNORECASE) for alias in aliases):
                candidates = [line]
                if index + 1 < len(lines):
                    candidates.append(lines[index + 1])
                if index + 2 < len(lines) and len(lines[index + 1]) < 35:
                    candidates.append(lines[index + 2])
                excerpt = " · ".join(candidates)
                point_match = re.search(r"(\d{1,3})\s*(?:points?|pts?)\b", excerpt, re.IGNORECASE)
                if point_match:
                    value = f"{point_match.group(1)} points"
                else:
                    tail = re.sub(rf"^.*?{re.escape(aliases[0])}", "", line, flags=re.IGNORECASE).strip(" :|-")
                    number_match = re.search(r"(?:^|\s)(\d{1,3})\s*$", tail)
                    value = f"{number_match.group(1)} points" if number_match else excerpt[:180]
                details.append({"factor": label, "value": value})
                break

    total_match = re.search(r"(?:total\s+(?:EOI\s+)?points|points\s+total|total\s+score)[^\d]{0,30}(\d{1,3})", text, re.IGNORECASE)
    subclass_match = re.search(r"\b(?:subclass|visa subclass)\s*[:#-]?\s*(189|190|491)\b", text, re.IGNORECASE)
    return {
        "totalPoints": int(total_match.group(1)) if total_match else None,
        "subclass": subclass_match.group(1) if subclass_match else "",
        "breakdown": details,
        "hasExtractedDetails": bool(details or total_match or subclass_match),
    }


async def _read_pdf(upload):
    if not upload.filename or os.path.splitext(upload.filename)[1].lower() != ".pdf":
        raise HTTPException(status_code=400, detail="Only PDF files are allowed.")
    content = await upload.read(MAX_PDF_SIZE + 1)
    if len(content) > MAX_PDF_SIZE:
        raise HTTPException(status_code=413, detail="Each PDF must be 10 MB or smaller.")
    if not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail=f"{upload.filename} is not a valid PDF.")
    try:
        reader = PdfReader(io.BytesIO(content), strict=False)
        pages = len(reader.pages)
        text = "\n".join((page.extract_text() or "") for page in reader.pages)
    except Exception:
        raise HTTPException(status_code=400, detail=f"Could not read {upload.filename}.")
    match = re.search(r"\bE\s*\d{8,12}\b", text, re.IGNORECASE)
    eoi_number = re.sub(r"\s+", "", match.group(0)).upper() if match else ""
    return content, pages, eoi_number, text


@router.get("")
def list_eoi_pdfs(current_user=Depends(get_current_user)):
    records = db.eoi_uploads.find({}).sort("updatedAt", -1)
    fs = gridfs.GridFS(db)
    results = []
    for record in records:
        for item in record.get("files", []):
            if item.get("fileType") != "POINTS" or item.get("pointsDetails") is not None:
                continue
            try:
                reader = PdfReader(io.BytesIO(fs.get(item["gridFsId"]).read()), strict=False)
                text = "\n".join((page.extract_text() or "") for page in reader.pages)
                item["pointsDetails"] = _extract_points_details(text)
                db.eoi_uploads.update_one(
                    {"_id": record["_id"], "files._id": item["_id"]},
                    {"$set": {"files.$.pointsDetails": item["pointsDetails"]}},
                )
            except Exception:
                item["pointsDetails"] = {"totalPoints": None, "subclass": "", "breakdown": [], "hasExtractedDetails": False}
        results.append(_serialize_record(record))
    return results


@router.post("")
async def upload_eoi_pdfs(
    applicantName: str = Form(...),
    eoiPdf: UploadFile | None = File(None),
    pointsPdf: UploadFile | None = File(None),
    current_user=Depends(get_current_user),
):
    name = " ".join(applicantName.split())
    if not name:
        raise HTTPException(status_code=400, detail="Applicant name is required.")
    files = [("EOI", eoiPdf), ("POINTS", pointsPdf)]
    files = [(kind, upload) for kind, upload in files if upload and upload.filename]
    if not files:
        raise HTTPException(status_code=400, detail="Select an EOI PDF or an EOI Points PDF.")

    parsed = []
    for kind, upload in files:
        content, pages, eoi_number, text = await _read_pdf(upload)
        points_details = _extract_points_details(text) if kind == "POINTS" else None
        parsed.append((kind, upload, content, pages, eoi_number, points_details))

    normalized_name = name.casefold()
    record = db.eoi_uploads.find_one({"applicantKey": normalized_name})
    existing_files = record.get("files", []) if record else []
    existing_types = {item.get("fileType") for item in existing_files}
    requested_types = {kind for kind, *_ in parsed}
    if len(existing_files) + len(parsed) > 2 or existing_types.intersection(requested_types):
        raise HTTPException(status_code=409, detail="This applicant already has that PDF type. Delete it before uploading a replacement.")

    fs = gridfs.GridFS(db)
    now = datetime.now(timezone.utc)
    added = []
    try:
        for kind, upload, content, pages, eoi_number, points_details in parsed:
            grid_id = fs.put(content, filename=os.path.basename(upload.filename), content_type="application/pdf")
            added.append({
                "_id": ObjectId(), "gridFsId": grid_id,
                "originalFileName": os.path.basename(upload.filename),
                "fileType": kind,
                "fileTypeLabel": PDF_TYPES[kind],
                "eoiNumber": eoi_number, "pages": pages,
                "pointsDetails": points_details,
                "uploadedAt": now, "uploadedBy": ObjectId(current_user["_id"]),
                "uploadedByName": current_user.get("name", "User"),
            })
        if record:
            db.eoi_uploads.update_one({"_id": record["_id"]}, {"$push": {"files": {"$each": added}}, "$set": {"applicantName": name, "updatedAt": now}})
            saved = db.eoi_uploads.find_one({"_id": record["_id"]})
        else:
            record_id = db.eoi_uploads.insert_one({
                "applicantName": name, "applicantKey": normalized_name,
                "files": added, "uploadedByName": current_user.get("name", "User"),
                "uploadedBy": ObjectId(current_user["_id"]), "createdAt": now, "updatedAt": now,
            }).inserted_id
            saved = db.eoi_uploads.find_one({"_id": record_id})
    except Exception:
        for item in added:
            try:
                fs.delete(item["gridFsId"])
            except Exception:
                pass
        raise
    return _serialize_record(saved)


@router.get("/{record_id}/files/{file_id}")
def open_eoi_pdf(record_id: str, file_id: str, current_user=Depends(get_current_user)):
    if not ObjectId.is_valid(record_id) or not ObjectId.is_valid(file_id):
        raise HTTPException(status_code=404, detail="PDF not found.")
    record = db.eoi_uploads.find_one({"_id": ObjectId(record_id)})
    item = next((entry for entry in record.get("files", []) if str(entry.get("_id")) == file_id), None) if record else None
    if not item:
        raise HTTPException(status_code=404, detail="PDF not found.")
    try:
        grid_out = gridfs.GridFS(db).get(item["gridFsId"])
    except Exception:
        raise HTTPException(status_code=404, detail="PDF file is missing.")
    filename = item.get("originalFileName", "EOI.pdf").replace('"', "")
    return Response(content=grid_out.read(), media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{filename}"', "Cache-Control": "no-store"})


@router.delete("/{record_id}/files/{file_id}")
def delete_eoi_pdf(record_id: str, file_id: str, current_user=Depends(get_current_user)):
    if not ObjectId.is_valid(record_id) or not ObjectId.is_valid(file_id):
        raise HTTPException(status_code=404, detail="PDF not found.")
    record = db.eoi_uploads.find_one({"_id": ObjectId(record_id)})
    item = next((entry for entry in record.get("files", []) if str(entry.get("_id")) == file_id), None) if record else None
    if not item:
        raise HTTPException(status_code=404, detail="PDF not found.")
    db.eoi_uploads.update_one({"_id": record["_id"]}, {"$pull": {"files": {"_id": ObjectId(file_id)}}})
    try:
        gridfs.GridFS(db).delete(item["gridFsId"])
    except Exception:
        pass
    if len(record.get("files", [])) == 1:
        db.eoi_uploads.delete_one({"_id": record["_id"]})
    return {"message": "EOI PDF deleted."}
