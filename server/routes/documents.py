import os
import shutil
import pathlib
import gridfs
import mimetypes
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException, Query
from fastapi.responses import FileResponse, Response
from utils.agreements import generate_agreement
from bson import ObjectId
from datetime import datetime, timezone
from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query
from utils.tra_activity import is_tra_lead, log_tra_activity
from utils.trash import archive_record
from utils.serialization import json_safe

router = APIRouter(prefix="/api/documents", tags=["documents"])

AGREEMENT_CATEGORIES = {"Client Agreement", "Payment Agreement"}


def _check_lead_access(lead_id, current_user):
    if not ObjectId.is_valid(str(lead_id)):
        raise HTTPException(status_code=400, detail="Invalid lead ID")
    query = {"_id": ObjectId(str(lead_id)), **get_lead_scope_query(current_user)}
    if not db.leads.find_one(query, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Lead not found")


def _attach_uploader_names(documents):
    uploader_ids = {
        str(document.get("uploadedBy"))
        for document in documents
        if ObjectId.is_valid(str(document.get("uploadedBy") or ""))
    }
    users = {
        str(user["_id"]): user
        for user in db.users.find(
            {"_id": {"$in": [ObjectId(user_id) for user_id in uploader_ids]}},
            {"name": 1, "email": 1},
        )
    } if uploader_ids else {}
    for document in documents:
        uploader_id = str(document.get("uploadedBy") or "")
        uploader = users.get(uploader_id) or {}
        document["uploadedBy"] = uploader_id
        document["uploadedByName"] = uploader.get("name") or uploader.get("email") or "Unknown user"
    return documents


def _legacy_primary_service_index(lead):
    services = [service for service in (lead or {}).get("services", []) if isinstance(service, dict)]
    if not services:
        return 0
    root_type = str((lead or {}).get("serviceType") or (lead or {}).get("preferredVisa") or "").strip().casefold()
    root_product = str((lead or {}).get("productLine") or "").strip().casefold()
    for index, service in enumerate(services):
        service_type = str(service.get("serviceType") or service.get("preferredVisa") or "").strip().casefold()
        product = str(service.get("productLine") or "").strip().casefold()
        if (not root_type or not service_type or root_type == service_type) and (not root_product or not product or root_product == product):
            return index
    return -1


def _lead_document_query(lead_id, service_index=None, lead=None):
    query = {"leadId": ObjectId(str(lead_id))}
    if service_index is None:
        return query
    scoped_documents = [{"serviceIndex": service_index}]
    # Documents uploaded before services were separated belong to the first service.
    if service_index == _legacy_primary_service_index(lead):
        scoped_documents.append({"serviceIndex": {"$exists": False}})
    query["$or"] = scoped_documents
    return query


def agreement_bytes(doc):
    if doc.get("gridFsId"):
        try:
            return gridfs.GridFS(db).get(doc["gridFsId"]).read()
        except gridfs.errors.NoFile:
            raise HTTPException(status_code=404, detail="Agreement PDF is missing.")
    base = pathlib.Path(UPLOAD_DIR).resolve()
    target = (base / doc["storedPath"]).resolve()
    if base not in target.parents or not target.is_file():
        raise HTTPException(status_code=404, detail="Agreement PDF is missing.")
    return target.read_bytes()


if os.environ.get("VERCEL"):
    UPLOAD_DIR = "/tmp/uploads"
else:
    UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "public", "uploads")

os.makedirs(UPLOAD_DIR, exist_ok=True)

# ─── File validation constants ────────────────────────────────────────────────
ALLOWED_EXTENSIONS = {".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png", ".gif", ".xlsx", ".xls"}
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB

@router.post("/case/{case_id}")
async def upload_document(
    case_id: str, 
    name: str = Form(...),
    file: UploadFile = File(...),
    current_user = Depends(get_current_user)
):
    case = db.immigration_cases.find_one({"_id": ObjectId(case_id)})
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")

    # Validate file type
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"File type '{ext}' is not allowed. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}")

    # Validate file size
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File too large. Maximum size is 10 MB.")
    await file.seek(0)

    safe_filename = f"{int(datetime.now().timestamp())}_{file.filename.replace(' ', '_')}"
    case_dir = os.path.join(UPLOAD_DIR, "cases", case_id)
    os.makedirs(case_dir, exist_ok=True)
    
    file_path = os.path.join(case_dir, safe_filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    doc = {
        "caseId": ObjectId(case_id),
        "name": name,
        "originalFileName": file.filename,
        "storedPath": f"cases/{case_id}/{safe_filename}",
        "uploadedAt": datetime.now(timezone.utc),
        "uploadedBy": ObjectId(current_user["_id"])
    }
    db.documents.insert_one(doc)
    return {"message": "Document uploaded"}

@router.get("/case/{case_id}")
def get_documents(case_id: str, current_user = Depends(get_current_user)):
    docs = list(db.documents.find({"caseId": ObjectId(case_id)}).sort("uploadedAt", -1))
    _attach_uploader_names(docs)
    for d in docs:
        d["_id"] = str(d["_id"])
        d["caseId"] = str(d["caseId"])
        d["uploadedBy"] = str(d["uploadedBy"])
    return docs

@router.get("/download/{doc_id}")
def download_document(doc_id: str, current_user = Depends(get_current_user)):
    doc = db.documents.find_one({"_id": ObjectId(doc_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    
    if doc.get("leadId"):
        _check_lead_access(doc["leadId"], current_user)
    if doc.get("gridFsId"):
        return Response(content=agreement_bytes(doc), media_type=mimetypes.guess_type(doc["originalFileName"])[0] or "application/octet-stream",
                        headers={"Content-Disposition": f'attachment; filename="{doc["originalFileName"]}"',
                                 "Cache-Control": "no-store"})
    file_path = os.path.join(UPLOAD_DIR, doc["storedPath"])
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File missing on disk")

    return FileResponse(path=file_path, filename=doc["originalFileName"], headers={"Cache-Control": "no-store"})

@router.get("/cases/{case_id}/{filename}")
def serve_case_file(case_id: str, filename: str, current_user=Depends(get_current_user)):
    # Prevent path traversal: resolve final path and ensure it stays within UPLOAD_DIR
    base = pathlib.Path(UPLOAD_DIR).resolve()
    target = (base / "cases" / case_id / filename).resolve()
    if not str(target).startswith(str(base)):
        raise HTTPException(status_code=400, detail="Invalid file path")
    if not target.exists():
        raise HTTPException(status_code=404, detail="File missing on disk")
    return FileResponse(path=str(target), filename=filename)

@router.post("/lead/{lead_id}")
async def upload_lead_document(
    lead_id: str,
    name: str = Form(...),
    category: str = Form("Other"),
    service_index: int | None = Form(None, alias="serviceIndex"),
    file: UploadFile = File(...),
    current_user = Depends(get_current_user)
):
    _check_lead_access(lead_id, current_user)
    lead = db.leads.find_one({"_id": ObjectId(lead_id)}, {"_id": 1, "preferredVisa": 1, "serviceType": 1, "productLine": 1, "visaType": 1, "skillsAssessmentBody": 1, "assessmentBody": 1, "mainAssessment": 1, "services": 1})
    if service_index is not None:
        service_count = len(lead.get("services") or [])
        service_not_found = service_index < -1
        if service_count:
            service_not_found = service_not_found or service_index >= service_count
        else:
            service_not_found = service_not_found or service_index not in (-1, 0)
        if service_not_found:
            raise HTTPException(status_code=404, detail="Service not found")

    # Validate file type
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"File type '{ext}' is not allowed. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}")

    # Validate file size
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File too large. Maximum size is 10 MB.")
    await file.seek(0)

    if category in AGREEMENT_CATEGORIES and db.documents.find_one(_lead_document_query(lead_id, service_index, lead) | {
        "category": category, "manualSigning.status": "pending_owner",
    }, {"_id": 1}):
        raise HTTPException(status_code=409, detail="The client has signed this agreement. Countersign it or delete the agreement before uploading a replacement.")

    if category in AGREEMENT_CATEGORIES or os.environ.get("VERCEL"):
        # Serverless local uploads disappear between instances; keep client files durable.
        grid_id = gridfs.GridFS(db).put(contents, filename=file.filename,
                                      content_type=mimetypes.guess_type(file.filename)[0] or "application/octet-stream")
        if category in AGREEMENT_CATEGORIES:
            db.documents.update_many(
                _lead_document_query(lead_id, service_index, lead) | {"category": category, "manualSigning.status": "pending_client"},
                {"$set": {"manualSigning.status": "revoked", "manualSigning.revokedAt": datetime.now(timezone.utc)},
                 "$unset": {"manualSigning.tokenHash": ""}},
            )
        doc = {
            "leadId": ObjectId(lead_id), "name": name, "category": category,
            "originalFileName": file.filename, "gridFsId": grid_id,
            "uploadedAt": datetime.now(timezone.utc), "uploadedBy": ObjectId(current_user["_id"]),
        }
        if service_index is not None:
            doc["serviceIndex"] = service_index
        db.documents.insert_one(doc)
        if category.casefold().startswith("skill assessment - "):
            db.activities.insert_one({"leadId": ObjectId(lead_id), "serviceIndex": service_index, "userId": ObjectId(str(current_user["_id"])), "type": "SKILL_ASSESSMENT", "body": f"Skill Assessment document uploaded: {category} - {file.filename}", "createdAt": datetime.now(timezone.utc)})
        elif is_tra_lead(lead) or "TRA" in category.upper():
            log_tra_activity(lead_id, current_user["_id"], f"TRA document uploaded: {category} — {file.filename}", "TRA_DOCUMENT_UPLOAD", service_index)
        return {"message": "Document uploaded"}

    safe_filename = f"{int(datetime.now().timestamp())}_{file.filename.replace(' ', '_')}"
    lead_dir = os.path.join(UPLOAD_DIR, "leads", lead_id)
    os.makedirs(lead_dir, exist_ok=True)
    
    file_path = os.path.join(lead_dir, safe_filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    doc = {
        "leadId": ObjectId(lead_id),
        "name": name,
        "category": category,
        "originalFileName": file.filename,
        "storedPath": f"leads/{lead_id}/{safe_filename}",
        "uploadedAt": datetime.now(timezone.utc),
        "uploadedBy": ObjectId(current_user["_id"])
    }
    if service_index is not None:
        doc["serviceIndex"] = service_index
    db.documents.insert_one(doc)
    if category.casefold().startswith("skill assessment - "):
        db.activities.insert_one({"leadId": ObjectId(lead_id), "serviceIndex": service_index, "userId": ObjectId(str(current_user["_id"])), "type": "SKILL_ASSESSMENT", "body": f"Skill Assessment document uploaded: {category} - {file.filename}", "createdAt": datetime.now(timezone.utc)})
    elif is_tra_lead(lead) or "TRA" in category.upper():
        log_tra_activity(lead_id, current_user["_id"], f"TRA document uploaded: {category} — {file.filename}", "TRA_DOCUMENT_UPLOAD", service_index)
    return {"message": "Document uploaded"}

@router.get("/lead/{lead_id}")
def get_lead_documents(lead_id: str, service_index: int | None = Query(None, alias="serviceIndex"), current_user = Depends(get_current_user)):
    _check_lead_access(lead_id, current_user)
    lead = db.leads.find_one({"_id": ObjectId(lead_id)}, {"services": 1, "serviceType": 1, "preferredVisa": 1, "productLine": 1})
    if service_index is not None:
        service_count = len(lead.get("services") or [])
        service_not_found = service_index < -1
        if service_count:
            service_not_found = service_not_found or service_index >= service_count
        else:
            service_not_found = service_not_found or service_index not in (-1, 0)
        if service_not_found:
            raise HTTPException(status_code=404, detail="Service not found")
    docs = list(db.documents.find(_lead_document_query(lead_id, service_index, lead)).sort("uploadedAt", -1))
    _attach_uploader_names(docs)
    for d in docs:
        d["_id"] = str(d["_id"])
        d["leadId"] = str(d["leadId"])
        if "caseId" in d:
            d["caseId"] = str(d["caseId"])
        d["uploadedBy"] = str(d["uploadedBy"])
        if d.get("gridFsId"):
            d["gridFsId"] = str(d["gridFsId"])
        if d.get("manualSigning"):
            # Keep client-visible signing status while never exposing access tokens or
            # internal GridFS references through the authenticated documents API.
            d["manualSigning"].pop("tokenHash", None)
            d["manualSigning"].pop("clientSignedPdfGridFsId", None)
            for key in ("signedDocumentId", "signedBy"):
                if d["manualSigning"].get(key) is not None:
                    d["manualSigning"][key] = str(d["manualSigning"][key])
    return json_safe(docs)

@router.delete("/{doc_id}")
def delete_document(doc_id: str, current_user = Depends(get_current_user)):
    if current_user["role"] != "CEO" and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Only CEO can delete documents")
    try:
        oid = ObjectId(doc_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid document ID")
    doc = db.documents.find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.get("leadId"):
        _check_lead_access(doc["leadId"], current_user)
    lead = db.leads.find_one({"_id": doc.get("leadId")}, {"_id": 1, "preferredVisa": 1, "serviceType": 1, "visaType": 1, "skillsAssessmentBody": 1, "assessmentBody": 1, "mainAssessment": 1, "services": 1})
    if str(doc.get("category") or "").casefold().startswith("skill assessment - "):
        db.activities.insert_one({"leadId": doc.get("leadId"), "serviceIndex": doc.get("serviceIndex"), "userId": ObjectId(str(current_user["_id"])), "type": "SKILL_ASSESSMENT", "body": f"Skill Assessment document deleted: {doc.get('category') or 'Document'} - {doc.get('originalFileName') or doc.get('name') or 'file'}", "createdAt": datetime.now(timezone.utc)})
    elif is_tra_lead(lead) or "TRA" in str(doc.get("category", "")).upper():
        log_tra_activity(doc.get("leadId"), current_user["_id"], f"TRA document deleted: {doc.get('category') or 'Document'} — {doc.get('originalFileName') or doc.get('name') or 'file'}", "TRA_DOCUMENT_DELETE", doc.get("serviceIndex"))
    archive_record(
        "documents", doc, "Documents", "Document", current_user,
        doc.get("originalFileName") or doc.get("name") or str(doc["_id"]),
    )
    # Keep the GridFS/file-system payload so Trash restore can recover the document exactly.
    return {"message": "Document moved to Trash"}


@router.post("/agreements/{kind}/preview")
def preview_agreement(kind: str, data: dict, current_user=Depends(get_current_user)):
    if kind not in ("client", "payment"):
        raise HTTPException(status_code=404, detail="Unknown agreement")
    content = generate_agreement(kind, data)
    return Response(content=content, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{kind}-agreement.pdf"'})
