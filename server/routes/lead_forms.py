"""Secure, single-form client links and persistent CRM form submissions."""
from __future__ import annotations

import base64
import hashlib
import hmac
from html import escape
import json
import os
import re
import secrets
import threading
from datetime import datetime, timedelta, timezone
from typing import Any

from bson import ObjectId
from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import BaseModel, Field, field_validator

from middleware.auth import get_current_user, get_lead_scope_query
from utils.db import db
from utils.rate_limiter import limiter
from utils.email_utils import send_reminder_email
from utils.lead_email import registered_email
from utils.filled_immigration_forms import (
    append_form_signature_record,
    fill_official_immigration_pdf,
    validate_signature_data_url,
)


router = APIRouter(prefix="/api/lead-forms", tags=["lead-forms"])

FORM_CATALOG = {
    "1002": {
        "title": "Form 1002",
        "description": "Application by a subclass 445 dependent child for a permanent partner visa",
    },
    "1006": {
        "title": "Form 1006",
        "description": "Application for a Bridging visa B to seek permission to travel",
    },
    "1023": {
        "title": "Form 1023",
        "description": "Notification of incorrect answer(s)",
    },
    "956a": {
        "title": "Form 956A",
        "description": "Appointment or withdrawal of an authorised recipient",
    },
    "888": {
        "title": "Form 888",
        "description": "Supporting statement in relation to a Partner or Prospective Marriage visa application",
    },
    "40": {
        "title": "Form 40",
        "description": "Sponsorship for migration to Australia (parent, aged dependent relative, remaining relative, carer)",
    },
    "80": {
        "title": "Form 80",
        "description": "Personal particulars for assessment including character assessment",
    },
    "1229": {
        "title": "Form 1229",
        "description": "Consent to grant an Australian visa to a child under 18 years of age",
    },
}
SHARE_EXPIRY_DAYS = 30
MAX_ANSWER_FIELDS = 220
MAX_ANSWER_VALUE_LENGTH = 12000
MAX_ANSWERS_BYTES = 65536
TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9_-]{40,64}$")
FIELD_NAME_PATTERN = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,79}$")
INSECURE_SESSION_FALLBACK = "pangaea_default_fallback_session_secret_change_in_production"
_INDEXES_READY = False
_INDEXES_LOCK = threading.Lock()


class CreateShareRequest(BaseModel):
    leadId: str = Field(min_length=24, max_length=24)
    formType: str = Field(min_length=1, max_length=20)
    sendEmail: bool = False


class FormAnswersRequest(BaseModel):
    answers: dict[str, Any]

    @field_validator("answers")
    @classmethod
    def validate_answers(cls, answers):
        if len(answers) > MAX_ANSWER_FIELDS:
            raise ValueError("Too many form fields.")
        for key, value in answers.items():
            if not isinstance(key, str) or not FIELD_NAME_PATTERN.fullmatch(key):
                raise ValueError("Invalid form field name.")
            if isinstance(value, str):
                if len(value) > MAX_ANSWER_VALUE_LENGTH:
                    raise ValueError("A form answer is too long.")
            elif value is not None and not isinstance(value, bool):
                raise ValueError("Form answers must be text or selections.")
        encoded = json.dumps(answers, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if len(encoded) > MAX_ANSWERS_BYTES:
            raise ValueError("The form is too large to save.")
        return answers


class SavePublicFormRequest(FormAnswersRequest):
    complete: bool = False


class ClientFormSignatureRequest(BaseModel):
    clientSignature: str = Field(min_length=1, max_length=3_000_000)
    clientConfirmed: bool = False


class OwnerFormSignatureRequest(BaseModel):
    ownerSignature: str = Field(min_length=1, max_length=3_000_000)
    ownerConfirmed: bool = False


class SaveStaffFormRequest(FormAnswersRequest):
    leadId: str = Field(min_length=24, max_length=24)
    formType: str = Field(min_length=1, max_length=20)

    @field_validator("leadId")
    @classmethod
    def validate_lead_id(cls, value):
        if not ObjectId.is_valid(value):
            raise ValueError("Choose a valid client.")
        return value

    @field_validator("formType")
    @classmethod
    def validate_form_type(cls, value):
        if value not in FORM_CATALOG:
            raise ValueError("This form is not available for CRM saving.")
        return value


def _now():
    return datetime.now(timezone.utc)


def _as_utc(value):
    if not isinstance(value, datetime):
        return datetime.min.replace(tzinfo=timezone.utc)
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _iso(value):
    return _as_utc(value).isoformat() if value else None


def _disable_caching(response: Response):
    response.headers["Cache-Control"] = "no-store, private"
    response.headers["Pragma"] = "no-cache"


def _ensure_indexes():
    global _INDEXES_READY
    if _INDEXES_READY:
        return
    with _INDEXES_LOCK:
        if _INDEXES_READY:
            return
        db.leadFormShares.create_index("tokenHash", unique=True)
        db.leadFormShares.create_index([("leadId", 1), ("createdAt", -1)])
        _INDEXES_READY = True


def _fernet() -> Fernet:
    """Encrypt sensitive form contents using a dedicated key or derived session key."""
    dedicated_key = os.environ.get("FORM_DATA_ENCRYPTION_KEY", "").strip()
    if dedicated_key:
        try:
            return Fernet(dedicated_key.encode("ascii"))
        except (ValueError, UnicodeEncodeError) as exc:
            raise HTTPException(status_code=503, detail="Secure form storage is not configured correctly.") from exc

    session_secret = os.environ.get("SESSION_SECRET", "").strip()
    if (not session_secret or len(session_secret) < 32
            or hmac.compare_digest(session_secret, INSECURE_SESSION_FALLBACK)):
        raise HTTPException(status_code=503, detail="Secure form storage is not configured.")

    # Domain separation keeps the encryption key distinct from the JWT signing key.
    derived_key = hmac.new(
        session_secret.encode("utf-8"),
        b"pangaea:lead-form-data:v1",
        hashlib.sha256,
    ).digest()
    return Fernet(base64.urlsafe_b64encode(derived_key))


def _encrypt_answers(answers: dict) -> str:
    try:
        plaintext = json.dumps(answers, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        return _fernet().encrypt(plaintext).decode("ascii")
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Form answers could not be saved.") from exc


def _decrypt_answers(encrypted: str) -> dict:
    candidates: list[Fernet] = []
    active_key_error = None
    try:
        candidates.append(_fernet())
    except HTTPException as exc:
        active_key_error = exc

    # Keep old keys in the server secret store during a planned key rotation.
    for key in os.environ.get("FORM_DATA_ENCRYPTION_KEY_PREVIOUS", "").split(","):
        key = key.strip()
        if not key:
            continue
        try:
            candidates.append(Fernet(key.encode("ascii")))
        except (ValueError, UnicodeEncodeError):
            continue

    # Older replies used a key derived from SESSION_SECRET. Continue accepting
    # it while that secret remains configured, even after a dedicated key is added.
    session_secret = os.environ.get("SESSION_SECRET", "").strip()
    if session_secret and len(session_secret) >= 32 and not hmac.compare_digest(session_secret, INSECURE_SESSION_FALLBACK):
        legacy_key = hmac.new(session_secret.encode("utf-8"), b"pangaea:lead-form-data:v1", hashlib.sha256).digest()
        candidates.append(Fernet(base64.urlsafe_b64encode(legacy_key)))

    if not candidates:
        raise HTTPException(status_code=503, detail="Secure form storage is not configured.") from active_key_error
    try:
        encrypted_bytes = encrypted.encode("ascii") if isinstance(encrypted, str) else b""
        for cipher in candidates:
            try:
                answers = json.loads(cipher.decrypt(encrypted_bytes).decode("utf-8"))
                if isinstance(answers, dict):
                    return answers
            except (InvalidToken, ValueError, UnicodeDecodeError, json.JSONDecodeError, TypeError):
                continue
    except (AttributeError, TypeError):
        pass
    raise HTTPException(status_code=503, detail="The saved answers are unavailable with the configured form-storage keys.")


def _answer_count(answers: dict) -> int:
    return sum(1 for value in answers.values() if value is True or isinstance(value, str) and bool(value.strip()))


def _form_signing_data(share: dict) -> dict | None:
    client_encrypted = share.get("clientSignatureEncrypted")
    owner_encrypted = share.get("ownerSignatureEncrypted")
    if not client_encrypted and not owner_encrypted:
        return None
    if not client_encrypted or not owner_encrypted:
        raise HTTPException(status_code=503, detail="The saved form signatures are incomplete.")
    client_signature = _decrypt_answers(client_encrypted)
    owner_signature = _decrypt_answers(owner_encrypted)
    return {
        "clientSignature": client_signature.get("signature", ""),
        "ownerSignature": owner_signature.get("signature", ""),
        "clientName": share.get("clientSignerName") or "Client",
        "ownerName": share.get("ownerSignerName") or "Pangaea Pathways",
        "clientSignedAt": _iso(share.get("clientSignedAt")),
        "ownerSignedAt": _iso(share.get("ownerSignedAt")),
    }


def _read_token(authorization: str | None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=404, detail="This form link is invalid or unavailable.")
    token = authorization[7:].strip()
    if not TOKEN_PATTERN.fullmatch(token):
        raise HTTPException(status_code=404, detail="This form link is invalid or unavailable.")
    return token


def _public_share(authorization: str | None, allowed_statuses: set[str] | None = None) -> dict:
    token = _read_token(authorization)
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    share = db.leadFormShares.find_one({"tokenHash": token_hash})
    if not share or share.get("status") not in (allowed_statuses or {"open"}) or _as_utc(share.get("expiresAt")) <= _now():
        raise HTTPException(status_code=410, detail="This form link has expired or is no longer available.")
    if share.get("formType") not in FORM_CATALOG:
        raise HTTPException(status_code=410, detail="This form link is no longer supported.")
    return share


def _pdf_response(form_type: str, answers: dict[str, Any], signing: dict | None = None) -> Response:
    try:
        pdf_bytes = fill_official_immigration_pdf(form_type, answers)
        if signing:
            pdf_bytes = append_form_signature_record(
                pdf_bytes, form_type,
                signing["clientSignature"], signing["ownerSignature"],
                signing.get("clientName", "Client"), signing.get("ownerName", "Pangaea Pathways"),
                signing.get("clientSignedAt", ""), signing.get("ownerSignedAt", ""),
            )
    except Exception as exc:
        # A malformed/updated source PDF should fail as a clear API response,
        # never as an HTML traceback or broken download.
        raise HTTPException(status_code=503, detail="The official PDF could not be generated. Please contact your representative.") from exc
    filename_state = "signed" if signing else "filled"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="Form-{form_type}-{filename_state}.pdf"', "Cache-Control": "no-store, private", "Pragma": "no-cache"},
    )


def _find_scoped_lead(lead_id: ObjectId, current_user: dict, include_email: bool = False):
    projection = {"_id": 1, "fullName": 1, "leadCode": 1, "branchId": 1}
    if include_email:
        projection.update({"email": 1, "emailAddresses.emailAddress": 1, "emailAddresses.isPreferred": 1})
    lead = db.leads.find_one(
        {"_id": lead_id, "isDeleted": {"$ne": True}, **get_lead_scope_query(current_user)},
        projection,
    )
    if not lead:
        raise HTTPException(status_code=404, detail="Client not found.")
    return lead


@router.post("/shares")
def create_share(payload: CreateShareRequest, response: Response, current_user=Depends(get_current_user), _rl=Depends(limiter.limit(20, 3600))):
    _disable_caching(response)
    if payload.formType not in FORM_CATALOG:
        raise HTTPException(status_code=400, detail="This form is not available for client sharing.")
    if not ObjectId.is_valid(payload.leadId):
        raise HTTPException(status_code=400, detail="Choose a valid client.")

    # Refuse to create a link unless the server can protect sensitive answers at rest.
    _fernet()
    _ensure_indexes()
    lead_id = ObjectId(payload.leadId)
    lead = _find_scoped_lead(lead_id, current_user, include_email=payload.sendEmail)
    now = _now()
    recipient_email = registered_email(lead) if payload.sendEmail else None
    public_app_url = os.environ.get("PUBLIC_APP_URL", "https://crm.pangaeapathways.com").strip().rstrip("/")
    if not re.fullmatch(r"https?://[A-Za-z0-9.-]+(?::\d{1,5})?", public_app_url):
        raise HTTPException(status_code=503, detail="The public CRM link URL is not configured correctly.")

    # A newly generated link replaces any unfinished links for this client/form.
    db.leadFormShares.update_many(
        {"leadId": lead_id, "formType": payload.formType, "status": {"$in": ["open", "pending_client_signature"]}},
        {"$set": {"status": "revoked", "revokedAt": now, "updatedAt": now}},
    )

    token = secrets.token_urlsafe(32)
    expires_at = now + timedelta(days=SHARE_EXPIRY_DAYS)
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    db.leadFormShares.insert_one({
        "leadId": lead_id,
        "formType": payload.formType,
        "tokenHash": token_hash,
        "status": "open",
        "answersEncrypted": _encrypt_answers({}),
        "answerCount": 0,
        "createdBy": current_user["_id"],
        "createdAt": now,
        "updatedAt": now,
        "expiresAt": expires_at,
    })
    share_url = f"{public_app_url}/shared/forms#{token}"
    email_sent = None
    email_message = None
    if recipient_email:
        form = FORM_CATALOG[payload.formType]
        form_title = form["title"]
        client_name = escape(str(lead.get("fullName") or "Client"))
        safe_form_title = escape(form_title)
        safe_share_url = escape(share_url, quote=True)
        html_content = (
            f"<p>Dear {client_name},</p>"
            f"<p>Pangaea Pathways has shared <strong>{safe_form_title}</strong> with you. "
            f"Use the secure link below to complete and sign the form. Pangaea Pathways will countersign after you:</p>"
            f'<p><a href="{safe_share_url}">Open your secure form</a></p>'
            f"<p>This private link expires in {SHARE_EXPIRY_DAYS} days.</p>"
            "<p>Regards,<br><strong>Pangaea Pathways</strong></p>"
        )
        text_content = (
            f"Dear {lead.get('fullName') or 'Client'},\n\n"
            f"Pangaea Pathways has shared {form_title} with you. Open, complete and sign it here. Pangaea Pathways will countersign after you:\n"
            f"{share_url}\n\nThis private link expires in {SHARE_EXPIRY_DAYS} days.\n\n"
            "Regards,\nPangaea Pathways"
        )
        email_sent, email_message = send_reminder_email(
            recipient_email, f"Complete {form_title} - Pangaea Pathways", html_content, text_content,
        )
    return {
        "token": token,
        "formType": payload.formType,
        "expiresAt": expires_at.isoformat(),
        "expiryDays": SHARE_EXPIRY_DAYS,
        "shareUrl": share_url,
        "emailSent": email_sent,
        "emailRecipient": recipient_email,
        "emailMessage": email_message,
    }


@router.get("/public")
@router.get("/public/{form_type}")
def get_public_form(
    response: Response,
    form_type: str | None = None,
    authorization: str | None = Header(default=None),
    _rl=Depends(limiter.limit(600, 60)),
):
    _disable_caching(response)
    if form_type is not None and form_type not in FORM_CATALOG:
        raise HTTPException(status_code=404, detail="This form link is invalid or unavailable.")
    share = _public_share(authorization, {"open", "pending_client_signature", "pending_owner_signature", "completed"})
    if form_type is not None and share["formType"] != form_type:
        raise HTTPException(status_code=404, detail="This form link is invalid or unavailable.")
    form = FORM_CATALOG[share["formType"]]
    return {
        "formType": share["formType"],
        "title": form["title"],
        "description": form["description"],
        "status": share.get("status", "open"),
        "signingComplete": share.get("status") == "completed" and bool(_form_signing_data(share)),
        "answers": _decrypt_answers(share.get("answersEncrypted", "")),
        "expiresAt": _iso(share.get("expiresAt")),
    }


@router.get("/public/{form_type}/pdf")
def download_public_form_pdf(
    form_type: str,
    response: Response,
    authorization: str | None = Header(default=None),
    _rl=Depends(limiter.limit(60, 60)),
):
    _disable_caching(response)
    if form_type not in FORM_CATALOG:
        raise HTTPException(status_code=404, detail="This form link is invalid or unavailable.")
    token = _read_token(authorization)
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    share = db.leadFormShares.find_one({"tokenHash": token_hash})
    if not share or share.get("formType") != form_type or share.get("status") not in {"open", "pending_client_signature", "pending_owner_signature", "completed"}:
        raise HTTPException(status_code=410, detail="This form link has expired or is no longer available.")
    if _as_utc(share.get("expiresAt")) <= _now():
        raise HTTPException(status_code=410, detail="This form link has expired or is no longer available.")
    status = share.get("status", "open")
    if status in {"pending_client_signature", "pending_owner_signature", "client_signing", "owner_signing"}:
        raise HTTPException(status_code=409, detail="The completed PDF will be available after both signatures are saved.")
    answers = _decrypt_answers(share.get("answersEncrypted", ""))
    signing = _form_signing_data(share) if status == "completed" else None
    return _pdf_response(form_type, answers, signing)


@router.post("/pdf/{form_type}")
def download_staff_form_pdf(form_type: str, payload: FormAnswersRequest, response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    if form_type not in FORM_CATALOG:
        raise HTTPException(status_code=404, detail="This immigration form is not available.")
    return _pdf_response(form_type, payload.answers)


@router.put("/public/{form_type}")
def save_public_form(
    form_type: str,
    payload: SavePublicFormRequest,
    response: Response,
    authorization: str | None = Header(default=None),
    _rl=Depends(limiter.limit(180, 300)),
):
    _disable_caching(response)
    if form_type not in FORM_CATALOG:
        raise HTTPException(status_code=404, detail="This form link is invalid or unavailable.")
    share = _public_share(authorization)
    if share["formType"] != form_type:
        raise HTTPException(status_code=404, detail="This form link is invalid or unavailable.")
    now = _now()
    fields = {
        "answersEncrypted": _encrypt_answers(payload.answers),
        "answerCount": _answer_count(payload.answers),
        "updatedAt": now,
    }
    if payload.complete:
        fields.update({"status": "pending_client_signature", "submittedAt": now})

    result = db.leadFormShares.update_one(
        {"_id": share["_id"], "status": "open", "expiresAt": {"$gt": now}},
        {"$set": fields},
    )
    if result.modified_count != 1:
        raise HTTPException(status_code=410, detail="This form link has expired or is no longer available.")
    return {"status": "pending_client_signature" if payload.complete else "saved", "savedAt": now.isoformat()}


@router.post("/public/sign")
def sign_public_form(
    payload: ClientFormSignatureRequest,
    response: Response,
    authorization: str | None = Header(default=None),
    _rl=Depends(limiter.limit(12, 300)),
):
    _disable_caching(response)
    if not payload.clientConfirmed:
        raise HTTPException(status_code=400, detail="Confirm that you are signing this form before submitting.")
    try:
        validate_signature_data_url(payload.clientSignature)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    share = _public_share(authorization, {"pending_client_signature"})
    now = _now()
    lead = db.leads.find_one({"_id": share["leadId"], "isDeleted": {"$ne": True}}, {"fullName": 1})
    if not lead:
        raise HTTPException(status_code=404, detail="Client not found.")
    claimed = db.leadFormShares.update_one(
        {"_id": share["_id"], "status": "pending_client_signature", "expiresAt": {"$gt": now}},
        {"$set": {"status": "client_signing", "updatedAt": now}},
    )
    if claimed.modified_count != 1:
        raise HTTPException(status_code=409, detail="This form has already been signed or is no longer available.")
    try:
        result = db.leadFormShares.update_one(
            {"_id": share["_id"], "status": "client_signing"},
            {"$set": {
                "status": "pending_owner_signature",
                "clientSignatureEncrypted": _encrypt_answers({"signature": payload.clientSignature}),
                "clientSignerName": str(lead.get("fullName") or "Client")[:120],
                "clientSignedAt": now,
                "clientConfirmed": True,
                "updatedAt": now,
            }},
        )
        if result.modified_count != 1:
            raise HTTPException(status_code=409, detail="The form status changed before your signature could be saved.")
    except Exception as exc:
        db.leadFormShares.update_one(
            {"_id": share["_id"], "status": "client_signing"},
            {"$set": {"status": "pending_client_signature", "updatedAt": _now()}},
        )
        if isinstance(exc, HTTPException):
            raise
        raise HTTPException(status_code=500, detail="Could not save your signature. Please try again.") from exc
    return {"status": "pending_owner_signature", "message": "Your signature is saved. Pangaea Pathways will countersign next."}


@router.get("/submissions")
def list_submissions(response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    accessible_leads = list(db.leads.find(
        {"isDeleted": {"$ne": True}, **get_lead_scope_query(current_user)},
        {"_id": 1, "fullName": 1, "leadCode": 1},
    ))
    if not accessible_leads:
        return []
    lead_map = {lead["_id"]: lead for lead in accessible_leads}
    cursor = db.leadFormShares.find(
        {"leadId": {"$in": list(lead_map)}, "formType": {"$in": list(FORM_CATALOG)}},
        {"tokenHash": 0},
    ).sort("createdAt", -1).limit(200)
    now = _now()
    results = []
    for share in cursor:
        try:
            lead = lead_map.get(share.get("leadId"), {})
            status = share.get("status", "open")
            if status in {"open", "pending_client_signature"} and _as_utc(share.get("expiresAt")) <= now:
                status = "expired"
            answer_count = share.get("answerCount")
            answers_unavailable = False
            try:
                readable_answers = _decrypt_answers(share.get("answersEncrypted", ""))
                if answer_count is None:
                    answer_count = _answer_count(readable_answers)
            except HTTPException:
                answer_count = answer_count if isinstance(answer_count, int) else 0
                answers_unavailable = True
            form = FORM_CATALOG.get(share.get("formType"), {})
            results.append({
                "id": str(share.get("_id", "")),
                "leadId": str(share.get("leadId", "")),
                "leadName": str(lead.get("fullName")) if lead.get("fullName") is not None else "Client",
                "leadCode": str(lead.get("leadCode")) if lead.get("leadCode") is not None else None,
                "formType": share.get("formType"),
                "formTitle": form.get("title", "Immigration form"),
                "status": status,
                "signingComplete": status == "completed" and bool(share.get("clientSignatureEncrypted") and share.get("ownerSignatureEncrypted")),
                "source": share.get("source", "client"),
                "answerCount": answer_count if isinstance(answer_count, int) else 0,
                "answersUnavailable": answers_unavailable,
                "createdAt": _iso(share.get("createdAt")),
                "updatedAt": _iso(share.get("updatedAt")),
                "submittedAt": _iso(share.get("submittedAt")),
                "clientSignedAt": _iso(share.get("clientSignedAt")),
                "ownerSignedAt": _iso(share.get("ownerSignedAt")),
                "ownerSignerName": share.get("ownerSignerName"),
                "expiresAt": _iso(share.get("expiresAt")),
            })
        except Exception:
            # Isolate malformed legacy records so one row cannot break Form Replies.
            continue
    return results


@router.post("/submissions")
def save_staff_submission(payload: SaveStaffFormRequest, response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    if payload.formType not in FORM_CATALOG:
        raise HTTPException(status_code=400, detail="This form is not available for CRM saving.")
    if not ObjectId.is_valid(payload.leadId):
        raise HTTPException(status_code=400, detail="Choose a valid client.")
    if _answer_count(payload.answers) == 0:
        raise HTTPException(status_code=400, detail="Enter at least one answer before saving the form.")

    lead_id = ObjectId(payload.leadId)
    _find_scoped_lead(lead_id, current_user)
    encrypted_answers = _encrypt_answers(payload.answers)
    now = _now()
    result = db.leadFormShares.insert_one({
        "leadId": lead_id,
        "formType": payload.formType,
        # Internal saved records are never usable as public links.
        "tokenHash": hashlib.sha256(secrets.token_urlsafe(32).encode("ascii")).hexdigest(),
        "status": "saved",
        "source": "staff",
        "answersEncrypted": encrypted_answers,
        "answerCount": _answer_count(payload.answers),
        "createdBy": current_user["_id"],
        "createdAt": now,
        "updatedAt": now,
    })
    return {"id": str(result.inserted_id), "status": "saved", "savedAt": now.isoformat()}


@router.get("/submissions/{share_id}")
def get_submission(share_id: str, response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    if not ObjectId.is_valid(share_id):
        raise HTTPException(status_code=404, detail="Form submission not found.")
    share = db.leadFormShares.find_one({"_id": ObjectId(share_id), "formType": {"$in": list(FORM_CATALOG)}})
    if not share:
        raise HTTPException(status_code=404, detail="Form submission not found.")
    lead = _find_scoped_lead(share["leadId"], current_user)
    form = FORM_CATALOG[share["formType"]]
    status = share.get("status", "open")
    if status in {"open", "pending_client_signature"} and _as_utc(share.get("expiresAt")) <= _now():
        status = "expired"
    answers_unavailable = False
    try:
        answers = _decrypt_answers(share.get("answersEncrypted", ""))
    except HTTPException:
        # Let the reply page explain a retired/lost key instead of returning a
        # server error or pretending the old answers were recovered.
        answers = {}
        answers_unavailable = True
    return {
        "id": str(share["_id"]),
        "leadId": str(share["leadId"]),
        "leadName": str(lead.get("fullName")) if lead.get("fullName") is not None else "Client",
        "leadCode": str(lead.get("leadCode")) if lead.get("leadCode") is not None else None,
        "formType": share["formType"],
        "formTitle": form["title"],
        "status": status,
        "signingComplete": status == "completed" and bool(_form_signing_data(share)),
        "source": share.get("source", "client"),
        "answers": answers,
        "answersUnavailable": answers_unavailable,
        "createdAt": _iso(share.get("createdAt")),
        "updatedAt": _iso(share.get("updatedAt")),
        "submittedAt": _iso(share.get("submittedAt")),
        "clientSignedAt": _iso(share.get("clientSignedAt")),
        "ownerSignedAt": _iso(share.get("ownerSignedAt")),
        "ownerSignerName": share.get("ownerSignerName"),
        "expiresAt": _iso(share.get("expiresAt")),
    }


@router.get("/submissions/{share_id}/pdf")
def download_submission_pdf(share_id: str, response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    if not ObjectId.is_valid(share_id):
        raise HTTPException(status_code=404, detail="Form submission not found.")
    share = db.leadFormShares.find_one({"_id": ObjectId(share_id), "formType": {"$in": list(FORM_CATALOG)}})
    if not share:
        raise HTTPException(status_code=404, detail="Form submission not found.")
    _find_scoped_lead(share["leadId"], current_user)
    try:
        answers = _decrypt_answers(share.get("answersEncrypted", ""))
    except HTTPException as exc:
        raise HTTPException(status_code=503, detail="This saved reply cannot be downloaded until its original form-storage key is restored.") from exc
    signing = _form_signing_data(share) if share.get("status") == "completed" else None
    return _pdf_response(share["formType"], answers, signing)


@router.post("/submissions/{share_id}/sign")
def sign_submission(share_id: str, payload: OwnerFormSignatureRequest, response: Response, current_user=Depends(get_current_user)):
    _disable_caching(response)
    if not ObjectId.is_valid(share_id):
        raise HTTPException(status_code=404, detail="Form submission not found.")
    if not payload.ownerConfirmed:
        raise HTTPException(status_code=400, detail="Confirm that you are authorised to countersign this form.")
    try:
        validate_signature_data_url(payload.ownerSignature)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    share = db.leadFormShares.find_one({"_id": ObjectId(share_id), "formType": {"$in": list(FORM_CATALOG)}})
    if not share:
        raise HTTPException(status_code=404, detail="Form submission not found.")
    lead = _find_scoped_lead(share["leadId"], current_user)
    if share.get("status") != "pending_owner_signature":
        raise HTTPException(status_code=409, detail="The client must sign this form before you can countersign it.")
    now = _now()
    claimed = db.leadFormShares.update_one(
        {"_id": share["_id"], "status": "pending_owner_signature"},
        {"$set": {"status": "owner_signing", "updatedAt": now}},
    )
    if claimed.modified_count != 1:
        raise HTTPException(status_code=409, detail="This form is already being countersigned. Refresh and try again.")
    owner_name = str(current_user.get("name") or current_user.get("fullName") or current_user.get("email") or "Pangaea Pathways")[:120]
    try:
        result = db.leadFormShares.update_one(
            {"_id": share["_id"], "status": "owner_signing"},
            {"$set": {
                "status": "completed",
                "ownerSignatureEncrypted": _encrypt_answers({"signature": payload.ownerSignature}),
                "ownerSignerName": owner_name,
                "ownerSignedAt": now,
                "ownerSignedBy": current_user["_id"],
                "ownerConfirmed": True,
                "updatedAt": now,
            }},
        )
        if result.modified_count != 1:
            raise HTTPException(status_code=409, detail="The form status changed before the countersignature could be saved.")
    except Exception as exc:
        db.leadFormShares.update_one(
            {"_id": share["_id"], "status": "owner_signing"},
            {"$set": {"status": "pending_owner_signature", "updatedAt": _now()}},
        )
        if isinstance(exc, HTTPException):
            raise
        raise HTTPException(status_code=500, detail="Could not save the countersignature. Please try again.") from exc
    return {"status": "completed", "ownerSignerName": owner_name, "ownerSignedAt": now.isoformat()}


@router.patch("/shares/{share_id}/revoke")
def revoke_share(share_id: str, current_user=Depends(get_current_user)):
    if not ObjectId.is_valid(share_id):
        raise HTTPException(status_code=404, detail="Form link not found.")
    share = db.leadFormShares.find_one({"_id": ObjectId(share_id)}, {"leadId": 1, "status": 1})
    if not share:
        raise HTTPException(status_code=404, detail="Form link not found.")
    _find_scoped_lead(share["leadId"], current_user)
    if share.get("status") not in {"open", "pending_client_signature"}:
        raise HTTPException(status_code=409, detail="Only an active form link awaiting client action can be revoked.")
    db.leadFormShares.update_one(
        {"_id": share["_id"], "status": {"$in": ["open", "pending_client_signature"]}},
        {"$set": {"status": "revoked", "revokedAt": _now(), "updatedAt": _now()}},
    )
    return {"status": "revoked"}
