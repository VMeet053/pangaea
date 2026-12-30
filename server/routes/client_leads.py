"""Private client lead intake links and staff review queue."""
from __future__ import annotations

import hashlib
import io
import json
import mimetypes
import re
import secrets
import threading
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import gridfs
from bson import ObjectId
from utils.financial_year import apply_financial_year
from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Response, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr, Field, ValidationError, field_validator

from middleware.auth import get_current_user
from models.schemas import LeadCreate
from routes.lead_forms import _as_utc, _decrypt_answers, _disable_caching, _encrypt_answers, _fernet
from routes.leads import _assign_branch_lead_code, _find_duplicate_client_lead, _sync_flat_properties
from utils.db import db
from utils.rate_limiter import limiter
from utils.student_pipeline import ensure_student_case


router = APIRouter(prefix="/api/client-leads", tags=["client-leads"])
LINK_EXPIRY_DAYS = 30
TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9_-]{40,64}$")
MAX_FILES = 10
MAX_TOTAL_FILE_SIZE = 25 * 1024 * 1024
ALLOWED_FILE_EXTENSIONS = {".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png", ".gif", ".xlsx", ".xls"}
MAX_FILE_SIZE = 10 * 1024 * 1024
INTAKE_DOCUMENT_CATEGORIES = {
    "Passport or identity document": "Identity",
    "Supporting document": "Other",
    **{category: category for category in ("Identity", "Academic", "English Test", "Financial", "Application", "Visa", "Other")},
}
_INDEXES_READY = False
_INDEXES_LOCK = threading.Lock()


class CreateClientLeadLink(BaseModel):
    branchId: str = Field(min_length=24, max_length=24)


class RejectClientLead(BaseModel):
    reason: str = Field(min_length=2, max_length=1000)

    @field_validator("reason")
    @classmethod
    def nonblank_reason(cls, value):
        value = value.strip()
        if len(value) < 2:
            raise ValueError("A short rejection reason is required.")
        return value


class ClientLeadAnswers(BaseModel):
    firstName: str = Field(min_length=1, max_length=80)
    lastName: str = Field(min_length=1, max_length=80)
    email: EmailStr
    phoneCode: str = Field(min_length=1, max_length=8)
    phoneNumber: str = Field(min_length=5, max_length=30)
    gender: str = Field(default="", max_length=40)
    dateOfBirth: str = Field(default="", max_length=20)
    maritalStatus: str = Field(default="", max_length=40)
    passportNumber: str = Field(min_length=3, max_length=40)
    countryOfPassport: str = Field(min_length=2, max_length=80)
    passportIssueDate: str = Field(default="", max_length=20)
    passportExpiryDate: str = Field(min_length=1, max_length=20)
    passportIssuePlace: str = Field(default="", max_length=120)
    placeOfBirth: str = Field(default="", max_length=120)
    currentVisaType: str = Field(default="", max_length=120)
    visaExpiryDate: str = Field(default="", max_length=20)
    preferredVisa: str = Field(default="", max_length=160)
    visaRejected: str = Field(default="No", max_length=10)
    visaRejectedCountries: str = Field(default="", max_length=500)
    travelledCountries: str = Field(default="", max_length=500)
    addressLine1: str = Field(min_length=2, max_length=200)
    addressLine2: str = Field(default="", max_length=200)
    city: str = Field(min_length=1, max_length=100)
    state: str = Field(default="", max_length=100)
    zipcode: str = Field(default="", max_length=20)
    country: str = Field(min_length=2, max_length=80)
    notes: str = Field(default="", max_length=2000)
    consentContact: bool

    @field_validator("firstName", "lastName", "passportNumber", "countryOfPassport", "phoneCode", "phoneNumber", "addressLine1", "city", "country")
    @classmethod
    def strip_required_text(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("This field is required.")
        return value

    @field_validator("consentContact")
    @classmethod
    def require_contact_consent(cls, value):
        if not value:
            raise ValueError("Consent is required to submit this form.")
        return value


def _now():
    return datetime.now(timezone.utc)


def _ensure_indexes():
    global _INDEXES_READY
    if _INDEXES_READY:
        return
    with _INDEXES_LOCK:
        if _INDEXES_READY:
            return
        db.clientLeadIntakes.create_index("tokenHash", unique=True, sparse=True)
        db.clientLeadIntakes.create_index([("branchId", 1), ("createdAt", -1)])
        _INDEXES_READY = True


def _branch_ids_for_user(user: dict) -> list[ObjectId]:
    active_branch_id = user.get("activeBranchId")
    if active_branch_id and ObjectId.is_valid(str(active_branch_id)):
        return [ObjectId(str(active_branch_id))]
    if user.get("role") == "CEO":
        return [branch["_id"] for branch in db.branches.find({}, {"_id": 1})]
    branch_id = user.get("branchId")
    if branch_id and ObjectId.is_valid(str(branch_id)):
        return [ObjectId(str(branch_id))]
    if user.get("role") == "DIRECTOR" and user.get("country"):
        country = str(user["country"]).strip().casefold()
        return [branch["_id"] for branch in db.branches.find({}, {"_id": 1, "country": 1})
                if str(branch.get("country") or "").strip().casefold() == country]
    return []


def _scoped_intake(intake_id: str, user: dict) -> dict:
    if not ObjectId.is_valid(intake_id):
        raise HTTPException(status_code=404, detail="Client lead submission not found.")
    intake = db.clientLeadIntakes.find_one({"_id": ObjectId(intake_id), "branchId": {"$in": _branch_ids_for_user(user)}})
    if not intake:
        raise HTTPException(status_code=404, detail="Client lead submission not found.")
    return intake


def _token_from_header(authorization: str | None) -> str:
    token = authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else ""
    if not TOKEN_PATTERN.fullmatch(token):
        raise HTTPException(status_code=404, detail="This client form link is invalid or unavailable.")
    return token


def _public_intake(authorization: str | None) -> dict:
    token = _token_from_header(authorization)
    intake = db.clientLeadIntakes.find_one({"tokenHash": hashlib.sha256(token.encode("ascii")).hexdigest()})
    if not intake or intake.get("status") != "link_open" or _as_utc(intake.get("expiresAt")) <= _now():
        raise HTTPException(status_code=410, detail="This client form link has expired or was already submitted.")
    return intake


def _public_answers(raw: str) -> dict:
    try:
        return ClientLeadAnswers.model_validate(json.loads(raw)).model_dump()
    except (json.JSONDecodeError, ValidationError, TypeError) as exc:
        detail = [{"loc": error.get("loc", []), "msg": error.get("msg", "Invalid value.")} for error in exc.errors()] if isinstance(exc, ValidationError) else "The form details are invalid."
        raise HTTPException(status_code=422, detail=detail) from exc


def _intake_summary(intake: dict) -> dict:
    answers = _decrypt_answers(intake.get("answersEncrypted", "{}"))
    branch = db.branches.find_one({"_id": intake["branchId"]}, {"name": 1, "country": 1}) or {}
    status = intake.get("status")
    if status == "link_open" and intake.get("expiresAt") and _as_utc(intake["expiresAt"]) <= _now():
        status = "expired"
    return {
        "id": str(intake["_id"]),
        "status": status,
        "clientName": f"{answers.get('firstName', '')} {answers.get('lastName', '')}".strip(),
        "email": answers.get("email", ""),
        "phone": f"{answers.get('phoneCode', '')} {answers.get('phoneNumber', '')}".strip(),
        "branchId": str(intake["branchId"]),
        "branchName": branch.get("name", "Branch"),
        "createdAt": intake.get("createdAt").isoformat() if intake.get("createdAt") else None,
        "submittedAt": intake.get("submittedAt").isoformat() if intake.get("submittedAt") else None,
        "reviewedAt": intake.get("reviewedAt").isoformat() if intake.get("reviewedAt") else None,
        "rejectionReason": intake.get("rejectionReason", ""),
        "leadId": str(intake["leadId"]) if intake.get("leadId") else None,
        "documentCount": len(intake.get("documents", [])),
    }


@router.post("/links")
def create_link(payload: CreateClientLeadLink, response: Response, current_user=Depends(get_current_user), _rl=Depends(limiter.limit(20, 3600))):
    _disable_caching(response)
    _ensure_indexes()
    branch_ids = _branch_ids_for_user(current_user)
    if not ObjectId.is_valid(payload.branchId) or ObjectId(payload.branchId) not in branch_ids:
        raise HTTPException(status_code=403, detail="Choose a branch in your CRM access scope.")
    branch_id = ObjectId(payload.branchId)
    if not db.branches.find_one({"_id": branch_id}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Branch not found.")

    token = secrets.token_urlsafe(32)
    now = _now()
    expires_at = now + timedelta(days=LINK_EXPIRY_DAYS)
    result = db.clientLeadIntakes.insert_one({
        "branchId": branch_id,
        "tokenHash": hashlib.sha256(token.encode("ascii")).hexdigest(),
        "status": "link_open",
        "answersEncrypted": _encrypt_answers({}),
        "documents": [],
        "createdBy": current_user["_id"],
        "createdAt": now,
        "expiresAt": expires_at,
    })
    return {"id": str(result.inserted_id), "token": token, "expiresAt": expires_at.isoformat()}


@router.get("/submissions")
def list_submissions(response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    branch_ids = _branch_ids_for_user(current_user)
    if not branch_ids:
        return []
    cursor = db.clientLeadIntakes.find(apply_financial_year({"branchId": {"$in": branch_ids}}, current_user, "createdAt")).sort("createdAt", -1).limit(250)
    return [_intake_summary(intake) for intake in cursor]


@router.get("/submissions/{intake_id}")
def get_submission(intake_id: str, response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    intake = _scoped_intake(intake_id, current_user)
    return {**_intake_summary(intake), "answers": _decrypt_answers(intake.get("answersEncrypted", "{}")),
            "documents": [{"name": item["name"], "category": item["category"], "size": item["size"], "index": i}
                          for i, item in enumerate(intake.get("documents", []))]}


@router.get("/submissions/{intake_id}/documents/{document_index}")
def download_submission_document(intake_id: str, document_index: int, current_user=Depends(get_current_user)):
    intake = _scoped_intake(intake_id, current_user)
    documents = intake.get("documents", [])
    if document_index < 0 or document_index >= len(documents):
        raise HTTPException(status_code=404, detail="Document not found.")
    document = documents[document_index]
    try:
        encrypted = gridfs.GridFS(db).get(document["gridFsId"]).read()
        contents = _fernet().decrypt(encrypted)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="The client document could not be opened securely.") from exc
    media_type = mimetypes.guess_type(document["name"])[0] or "application/octet-stream"
    return StreamingResponse(io.BytesIO(contents), media_type=media_type,
                             headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(document['name'])}", "Cache-Control": "no-store, private"})


@router.get("/public")
def get_public_form(response: Response, authorization: str | None = Header(default=None), _rl=Depends(limiter.limit(120, 60))):
    _disable_caching(response)
    intake = _public_intake(authorization)
    return {"expiresAt": intake["expiresAt"].isoformat(), "title": "Client lead information"}


@router.post("/public/submit")
async def submit_public_form(response: Response, answers: str = Form(...), categories: str = Form("[]"), files: list[UploadFile] = File(default=[]),
                             authorization: str | None = Header(default=None), _rl=Depends(limiter.limit(8, 600))):
    _disable_caching(response)
    intake = _public_intake(authorization)
    parsed_answers = _public_answers(answers)
    try:
        file_categories = json.loads(categories)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=422, detail="Document details are invalid.") from exc
    if not isinstance(file_categories, list) or len(file_categories) != len(files):
        raise HTTPException(status_code=422, detail="Document details are invalid.")
    if not files or len(files) > MAX_FILES:
        raise HTTPException(status_code=422, detail="Upload the required passport or identity document (up to 10 files).")

    prepared_documents = []
    total_size = 0
    for upload, category in zip(files, file_categories):
        filename = (upload.filename or "").replace("\\", "/").split("/")[-1].strip()
        extension = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        if extension not in ALLOWED_FILE_EXTENSIONS:
            raise HTTPException(status_code=400, detail="Use PDF, Word, Excel, JPG, PNG or GIF documents.")
        if not isinstance(category, str) or category not in INTAKE_DOCUMENT_CATEGORIES:
            raise HTTPException(status_code=400, detail="A document category is invalid.")
        contents = await upload.read(MAX_FILE_SIZE + 1)
        if not contents or len(contents) > MAX_FILE_SIZE:
            raise HTTPException(status_code=413, detail="Each document must be 10 MB or smaller.")
        total_size += len(contents)
        if total_size > MAX_TOTAL_FILE_SIZE:
            raise HTTPException(status_code=413, detail="All documents together must be 25 MB or smaller.")
        prepared_documents.append({
            "name": filename[:240], "category": category, "size": len(contents),
            "encryptedContents": _fernet().encrypt(contents),
        })
    if not any(INTAKE_DOCUMENT_CATEGORIES[doc["category"]] == "Identity" for doc in prepared_documents):
        raise HTTPException(status_code=422, detail="Upload a passport or identity document.")

    fs = gridfs.GridFS(db)
    stored_documents = []
    try:
        for document in prepared_documents:
            grid_id = fs.put(document["encryptedContents"], filename=document["name"], content_type="application/x-fernet")
            stored_documents.append({"name": document["name"], "category": document["category"], "size": document["size"], "gridFsId": grid_id})
    except Exception:
        for document in stored_documents:
            fs.delete(document["gridFsId"])
        raise

    now = _now()
    result = db.clientLeadIntakes.update_one(
        {"_id": intake["_id"], "status": "link_open", "expiresAt": {"$gt": now}},
        {"$set": {"answersEncrypted": _encrypt_answers(parsed_answers), "documents": stored_documents,
                  "status": "submitted", "submittedAt": now, "updatedAt": now}, "$unset": {"tokenHash": ""}},
    )
    if result.modified_count != 1:
        for document in stored_documents:
            fs.delete(document["gridFsId"])
        raise HTTPException(status_code=410, detail="This form link is no longer available.")
    return {"status": "submitted"}


@router.post("/submissions/{intake_id}/accept")
def accept_submission(intake_id: str, response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    intake = _scoped_intake(intake_id, current_user)
    if intake.get("status") == "accepted" and intake.get("leadId"):
        return {"status": "accepted", "leadId": str(intake["leadId"])}
    claim = db.clientLeadIntakes.update_one({"_id": intake["_id"], "status": "submitted"},
                                           {"$set": {"status": "processing", "reviewedBy": current_user["_id"], "reviewedAt": _now()}})
    if claim.modified_count != 1:
        raise HTTPException(status_code=409, detail="This submission is not awaiting review.")
    try:
        answers = _decrypt_answers(intake.get("answersEncrypted", "{}"))
        lead = db.leads.find_one({"clientIntakeId": intake["_id"]})
        if not lead:
            full_name = f"{answers.get('firstName', '').strip()} {answers.get('lastName', '').strip()}".strip()
            lead_payload = {
                "firstName": answers["firstName"], "lastName": answers["lastName"], "fullName": full_name,
                "email": str(answers["email"]), "phone": f"{answers['phoneCode']} {answers['phoneNumber']}",
                "phoneNumbers": [{"contactType": "Personal", "contactCode": answers["phoneCode"], "contactNumber": answers["phoneNumber"], "isPreferred": True}],
                "emailAddresses": [{"emailType": "Personal", "emailAddress": str(answers["email"]), "isPreferred": True}],
                "gender": answers.get("gender", ""), "dateOfBirth": answers.get("dateOfBirth", ""),
                "maritalStatus": answers.get("maritalStatus", ""), "passportNumber": answers["passportNumber"],
                "countryOfPassport": answers["countryOfPassport"], "passportIssueDate": answers.get("passportIssueDate", ""),
                "passportExpiryDate": answers["passportExpiryDate"], "passportIssuePlace": answers.get("passportIssuePlace", ""),
                "placeOfBirth": answers.get("placeOfBirth", ""), "currentVisaType": answers.get("currentVisaType", ""),
                "visaExpiryDate": answers.get("visaExpiryDate", ""), "preferredVisa": answers.get("preferredVisa", ""),
                "visaRejected": answers.get("visaRejected", "No"),
                "visaRejectedCountries": [country.strip() for country in answers.get("visaRejectedCountries", "").split(",") if country.strip()],
                "travelledCountries": answers.get("travelledCountries", ""),
                "addresses": [{"addressType": "Permanent", "isDefault": True, "addressLine1": answers["addressLine1"],
                               "addressLine2": answers.get("addressLine2", ""), "city": answers["city"], "state": answers.get("state", ""),
                               "zipcode": answers.get("zipcode", ""), "country": answers["country"]}],
                "branchId": str(intake["branchId"]), "productLine": "AUSTRALIA", "source": "CLIENT_FORM",
                "leadStatus": "NEW", "consentContact": True, "notes": answers.get("notes", ""), "tags": ["Client Form"],
            }
            lead_data = LeadCreate.model_validate(lead_payload).model_dump(exclude_unset=True)
            _sync_flat_properties(lead_data)
            duplicate = _find_duplicate_client_lead(lead_data)
            if duplicate:
                raise HTTPException(status_code=409, detail=f"A matching lead already exists ({duplicate.get('leadCode') or duplicate['_id']}). Open it and review the intake before adding another.")
            lead_data["branchId"] = intake["branchId"]
            lead_data["createdAt"] = _now()
            lead_data["updatedAt"] = lead_data["createdAt"]
            lead_data["createdBy"] = current_user["_id"]
            lead_data["consentAt"] = _now()
            lead_data["clientIntakeId"] = intake["_id"]
            max_lead = db.leads.find_one(sort=[("leadNo", -1)], projection={"leadNo": 1})
            lead_data["leadNo"] = (max_lead.get("leadNo") or 0) + 1 if max_lead else 1
            _assign_branch_lead_code(lead_data)
            inserted = db.leads.insert_one(lead_data)
            lead = {**lead_data, "_id": inserted.inserted_id}
            ensure_student_case(db, lead, current_user["_id"])

        fs = gridfs.GridFS(db)
        for index, document in enumerate(intake.get("documents", [])):
            if db.documents.find_one({"leadId": lead["_id"], "clientIntakeId": intake["_id"], "intakeDocumentIndex": index}, {"_id": 1}):
                continue
            encrypted_contents = fs.get(document["gridFsId"]).read()
            contents = _fernet().decrypt(encrypted_contents)
            grid_id = fs.put(contents, filename=document["name"], content_type=mimetypes.guess_type(document["name"])[0] or "application/octet-stream")
            db.documents.insert_one({
                "leadId": lead["_id"], "name": document["name"],
                "category": INTAKE_DOCUMENT_CATEGORIES.get(document["category"], "Other"),
                "clientFormCategory": document["category"],
                "originalFileName": document["name"], "gridFsId": grid_id,
                "uploadedAt": intake.get("submittedAt") or _now(), "uploadedBy": current_user["_id"],
                "clientIntakeId": intake["_id"], "intakeDocumentIndex": index,
            })

        db.clientLeadIntakes.update_one({"_id": intake["_id"], "status": "processing"},
                                        {"$set": {"status": "accepted", "leadId": lead["_id"], "reviewedAt": _now()}})
        return {"status": "accepted", "leadId": str(lead["_id"]), "leadCode": lead.get("leadCode")}
    except Exception:
        db.clientLeadIntakes.update_one({"_id": intake["_id"], "status": "processing"},
                                        {"$set": {"status": "submitted"}, "$unset": {"reviewedBy": "", "reviewedAt": ""}})
        raise


@router.patch("/submissions/{intake_id}/reject")
def reject_submission(intake_id: str, payload: RejectClientLead, response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    intake = _scoped_intake(intake_id, current_user)
    result = db.clientLeadIntakes.update_one({"_id": intake["_id"], "status": "submitted"},
                                             {"$set": {"status": "rejected", "rejectionReason": payload.reason.strip(),
                                                       "reviewedBy": current_user["_id"], "reviewedAt": _now()}})
    if result.modified_count != 1:
        raise HTTPException(status_code=409, detail="Only a pending submission can be rejected.")
    return {"status": "rejected"}


@router.patch("/submissions/{intake_id}/revoke")
def revoke_link(intake_id: str, response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    intake = _scoped_intake(intake_id, current_user)
    result = db.clientLeadIntakes.update_one({"_id": intake["_id"], "status": "link_open"},
                                             {"$set": {"status": "revoked", "revokedAt": _now()}, "$unset": {"tokenHash": ""}})
    if result.modified_count != 1:
        raise HTTPException(status_code=409, detail="Only an unsubmitted client link can be revoked.")
    return {"status": "revoked"}
