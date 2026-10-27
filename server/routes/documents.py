import os
import shutil
import pathlib
import gridfs
import mimetypes
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse, Response
from utils.agreements import generate_agreement
from bson import ObjectId
from datetime import datetime, timezone
from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query
from utils.tra_activity import is_tra_lead, log_tra_activity

router = APIRouter(prefix="/api/documents", tags=["documents"])

AGREEMENT_CATEGORIES = {"Client Agreement", "Payment Agreement"}


def _tra_stage_for_document_category(category):
    upper_category = str(category or "").upper()
    if "PSA" in upper_category:
        return "PSA"
    if any(code in upper_category for code in ("EVR", "SPR", "ECF")):
        return "JRE"
    if "JRWA" in upper_category:
        return "JRWA"
    return None


def _check_lead_access(lead_id, current_user):
    if not ObjectId.is_valid(str(lead_id)):
        raise HTTPException(status_code=400, detail="Invalid lead ID")
    query = {"_id": ObjectId(str(lead_id)), **get_lead_scope_query(current_user)}
    if not db.leads.find_one(query, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Lead not found")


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
    traStage: str = Form(None),
    file: UploadFile = File(...),
    current_user = Depends(get_current_user)
):
    _check_lead_access(lead_id, current_user)
    lead = db.leads.find_one({"_id": ObjectId(lead_id)}, {"_id": 1, "preferredVisa": 1, "serviceType": 1, "visaType": 1, "services": 1})
    if traStage not in ("PSA", "JRE", "JRWA", "JRFA"):
        traStage = None
    if not traStage:
        traStage = _tra_stage_for_document_category(category)

    # Validate file type
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"File type '{ext}' is not allowed. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}")

    # Validate file size
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File too large. Maximum size is 10 MB.")
    await file.seek(0)

    if category in AGREEMENT_CATEGORIES or os.environ.get("VERCEL"):
        # Serverless local uploads disappear between instances; keep client files durable.
        grid_id = gridfs.GridFS(db).put(contents, filename=file.filename,
                                      content_type=mimetypes.guess_type(file.filename)[0] or "application/octet-stream")
        doc = {
            "leadId": ObjectId(lead_id), "name": name, "category": category,
            "originalFileName": file.filename, "gridFsId": grid_id,
            "uploadedAt": datetime.now(timezone.utc), "uploadedBy": ObjectId(current_user["_id"]),
        }
        if (is_tra_lead(lead) or "TRA" in category.upper()) and traStage:
            doc["traStage"] = traStage
        db.documents.insert_one(doc)
        if is_tra_lead(lead) or "TRA" in category.upper():
            log_tra_activity(lead_id, current_user["_id"], f"TRA document uploaded: {category} — {file.filename}", "TRA_DOCUMENT_UPLOAD", traStage)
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
    if (is_tra_lead(lead) or "TRA" in category.upper()) and traStage:
        doc["traStage"] = traStage
    db.documents.insert_one(doc)
    if is_tra_lead(lead) or "TRA" in category.upper():
        log_tra_activity(lead_id, current_user["_id"], f"TRA document uploaded: {category} — {file.filename}", "TRA_DOCUMENT_UPLOAD", traStage)
    return {"message": "Document uploaded"}

@router.get("/lead/{lead_id}")
def get_lead_documents(lead_id: str, current_user = Depends(get_current_user)):
    _check_lead_access(lead_id, current_user)
    docs = list(db.documents.find({"leadId": ObjectId(lead_id)}).sort("uploadedAt", -1))
    for d in docs:
        d["_id"] = str(d["_id"])
        d["leadId"] = str(d["leadId"])
        if "caseId" in d:
            d["caseId"] = str(d["caseId"])
        d["uploadedBy"] = str(d["uploadedBy"])
        if d.get("gridFsId"):
            d["gridFsId"] = str(d["gridFsId"])
    return docs

@router.delete("/{doc_id}")
def delete_document(doc_id: str, current_user = Depends(get_current_user)):
    if current_user["role"] != "CEO":
        raise HTTPException(status_code=403, detail="Only CEO can delete documents")
    try:
        oid = ObjectId(doc_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid document ID")
    doc = db.documents.find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    lead = db.leads.find_one({"_id": doc.get("leadId")}, {"_id": 1, "preferredVisa": 1, "serviceType": 1, "visaType": 1, "services": 1})
    should_log_tra_delete = is_tra_lead(lead) or "TRA" in str(doc.get("category", "")).upper()
    delete_activity = f"TRA document deleted: {doc.get('category') or 'Document'} — {doc.get('originalFileName') or doc.get('name') or 'file'}"
    document_stage = doc.get("traStage") or _tra_stage_for_document_category(doc.get("category"))
    if doc.get("gridFsId"):
        gridfs.GridFS(db).delete(doc["gridFsId"])
        db.documents.delete_one({"_id": oid})
        if should_log_tra_delete:
            log_tra_activity(doc.get("leadId"), current_user["_id"], delete_activity, "TRA_DOCUMENT_DELETE", document_stage)
        return {"message": "Document deleted"}
    base = pathlib.Path(UPLOAD_DIR).resolve()
    file_path = (base / doc["storedPath"]).resolve()
    if base not in file_path.parents:
        raise HTTPException(status_code=400, detail="Invalid document path")
    try:
        file_path.unlink(missing_ok=True)
    except OSError:
        raise HTTPException(status_code=500, detail="Could not remove the file. Please try again.")
    db.documents.delete_one({"_id": oid})
    if should_log_tra_delete:
        log_tra_activity(doc.get("leadId"), current_user["_id"], delete_activity, "TRA_DOCUMENT_DELETE", document_stage)
    return {"message": "Document deleted"}


@router.post("/agreements/{kind}/preview")
def preview_agreement(kind: str, data: dict, current_user=Depends(get_current_user)):
    if kind not in ("client", "payment"):
        raise HTTPException(status_code=404, detail="Unknown agreement")
    content = generate_agreement(kind, data)
    return Response(content=content, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{kind}-agreement.pdf"'})
