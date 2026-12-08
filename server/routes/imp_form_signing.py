"""Independent client e-signature links and signed copies for IMP Forms."""
from __future__ import annotations

import base64
import hashlib
from html import escape
import io
import json
import os
import re
import secrets
import threading
from datetime import datetime, timedelta, timezone
from typing import Any

from bson import ObjectId
from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import BaseModel, Field, field_validator
from PIL import Image
from pypdf import PdfReader, PdfWriter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from middleware.auth import get_current_user
from routes.lead_forms import FORM_CATALOG, _answer_count, _decrypt_answers, _encrypt_answers, _fernet
from utils.db import db
from utils.email_utils import send_reminder_email
from utils.filled_immigration_forms import fill_official_immigration_pdf
from utils.rate_limiter import limiter


router = APIRouter(prefix="/api/imp-forms/signings", tags=["imp-form-signing"])
SHARE_EXPIRY_DAYS = 30
MAX_ANSWER_FIELDS = 220
MAX_ANSWER_VALUE_LENGTH = 12000
MAX_ANSWERS_BYTES = 65536
TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9_-]{40,64}$")
FIELD_NAME_PATTERN = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,79}$")

# Boxes are measured from the top-left of each A4 PDF page. Each form keeps
# the official signer order, optionality and any answer fields that can
# prefill that signer's name in the secure web form.
SIGNATURE_LAYOUTS = {
    "1002": [
        {"key": "mainApplicant", "label": "Main applicant", "required": True, "nameFields": ["valuesSigner1Name"], "page": 8, "box": (93.7, 457.8, 192.5, 43.1), "date": (93.7, 514.0, 85.0, 17.0)},
        {"key": "additionalAdult1", "label": "Other adult included 1", "required": False, "nameFields": ["valuesSigner2Name"], "page": 8, "box": (93.7, 546.0, 192.5, 43.1)},
        {"key": "additionalAdult2", "label": "Other adult included 2", "required": False, "nameFields": ["valuesSigner3Name"], "page": 8, "box": (93.7, 626.0, 192.5, 43.1)},
        {"key": "additionalAdult3", "label": "Other adult included 3", "required": False, "nameFields": ["valuesSigner4Name"], "page": 8, "box": (93.7, 704.0, 192.5, 43.1)},
        {"key": "parent", "label": "Parent / guardian", "required": True, "nameFields": ["parentGivenNames", "parentFamilyName"], "page": 8, "box": (380.0, 467.0, 192.5, 43.1), "date": (380.0, 523.0, 85.0, 17.0)},
        {"key": "child", "label": "Child applicant", "required": True, "nameFields": ["childGivenNames", "childFamilyName"], "page": 8, "box": (380.0, 555.5, 192.5, 43.1), "date": (380.0, 612.0, 85.0, 17.0)},
    ],
    "1006": [
        {"key": "mainApplicant", "label": "Main applicant", "required": True, "nameFields": ["mainGivenNames", "mainFamilyName"], "page": 7, "box": (388.3, 243.5, 184.5, 42.6), "date": (388.3, 300.0, 85.0, 17.0)},
        {"key": "applicant2", "label": "Applicant 2", "required": False, "page": 7, "box": (388.3, 330.5, 184.5, 42.6), "date": (388.3, 387.0, 85.0, 17.0)},
        {"key": "applicant3", "label": "Applicant 3", "required": False, "page": 7, "box": (388.3, 417.5, 184.5, 42.6), "date": (388.3, 474.0, 85.0, 17.0)},
        {"key": "applicant4", "label": "Applicant 4", "required": False, "page": 7, "box": (388.3, 504.5, 184.5, 42.6), "date": (388.3, 561.0, 85.0, 17.0)},
        {"key": "applicant5", "label": "Applicant 5", "required": False, "page": 7, "box": (388.3, 591.5, 184.5, 42.6), "date": (388.3, 648.0, 85.0, 17.0)},
        {"key": "applicant6", "label": "Applicant 6", "required": False, "page": 7, "box": (388.3, 678.5, 184.5, 42.6), "date": (388.3, 735.0, 85.0, 17.0)},
    ],
    "1023": [
        {"key": "applicant", "label": "Applicant", "required": True, "page": 3, "box": (328.9, 386.2, 243.5, 42.3), "date": (380.0, 441.0, 85.0, 17.0)},
        {"key": "otherAdult1", "label": "Other applicant 1 (18 or over)", "required": False, "page": 3, "box": (328.9, 481.0, 243.5, 42.3), "date": (380.0, 535.0, 85.0, 17.0)},
        {"key": "otherAdult2", "label": "Other applicant 2 (18 or over)", "required": False, "page": 3, "box": (328.9, 576.0, 243.5, 42.3), "date": (380.0, 629.0, 85.0, 17.0)},
        {"key": "otherAdult3", "label": "Other applicant 3 (18 or over)", "required": False, "page": 3, "box": (328.9, 671.0, 243.5, 42.3), "date": (380.0, 724.0, 85.0, 17.0)},
    ],
    "1229": [
        {"key": "parent1", "label": "Parent / person with parental responsibility 1", "required": True, "nameFields": ["parent1GivenNames", "parent1FamilyName"], "page": 3, "box": (93.7, 739.5, 192.5, 42.3), "date": (93.7, 795.0, 85.0, 17.0)},
        {"key": "parent2", "label": "Parent / person with parental responsibility 2", "required": False, "nameFields": ["parent2GivenNames", "parent2FamilyName"], "page": 3, "box": (380.0, 739.5, 192.5, 42.3), "date": (380.0, 795.0, 85.0, 17.0)},
    ],
    "40": [
        {"key": "sponsor", "label": "Sponsor declaration", "required": True, "page": 13, "box": (376.1, 230.0, 191.8, 39.8), "date": (376.7, 282.9, 85.7, 14.3)},
        {"key": "sponsorBiometrics", "label": "Sponsor biometrics declaration", "required": False, "sameNameAs": "sponsor", "nameWhen": {"field": "biometricsConsent", "equals": "yes"}, "page": 13, "box": (376.1, 566.0, 191.8, 39.8), "date": (376.7, 619.0, 85.7, 14.3)},
        {"key": "partner", "label": "Partner approval", "required": False, "nameFields": ["partnerGivenNames", "partnerFamilyName"], "nameWhen": {"field": "partnerApproval", "nonEmpty": True}, "page": 14, "box": (92.5, 246.0, 191.8, 39.8), "date": (92.5, 299.0, 85.7, 14.3)},
    ],
    "80": [
        {"key": "applicant", "label": "Applicant", "required": True, "page": 17, "box": (388.3, 179.3, 184.5, 42.5), "date": (388.3, 236.0, 85.0, 17.0)},
    ],
    "888": [
        {"key": "statementMaker", "label": "Person making the statement", "required": True, "page": 1, "box": (380.0, 557.3, 192.5, 43.1), "date": (380.0, 614.0, 85.0, 17.0)},
    ],
    "956a": [
        {"key": "applicant", "label": "Your declaration", "required": True, "nameFields": ["givenNames", "familyName"], "page": 5, "box": (380.1, 350.0, 187.7, 39.8), "date": (381.4, 403.0, 85.5, 14.0)},
        {"key": "authorizedRecipient", "label": "Authorised recipient", "required": False, "nameFields": ["recipientGivenNames", "recipientFamilyName"], "page": 5, "box": (96.5, 270.0, 187.7, 39.8), "date": (96.5, 316.0, 85.5, 14.0)},
        {"key": "otherPerson1", "label": "Other person 1 (aged 16 or over)", "required": False, "page": 5, "box": (380.1, 482.0, 187.7, 39.8), "date": (380.1, 538.0, 85.5, 14.0)},
        {"key": "otherPerson2", "label": "Other person 2 (aged 16 or over)", "required": False, "page": 5, "box": (380.1, 566.0, 187.7, 39.8), "date": (380.1, 622.0, 85.5, 14.0)},
        {"key": "otherPerson3", "label": "Other person 3 (aged 16 or over)", "required": False, "page": 5, "box": (380.1, 650.0, 187.7, 39.8), "date": (380.1, 706.0, 85.5, 14.0)},
    ],
}

# Some working-copy fields map onto the official PDF's signature date/text
# widgets. Once the client has signed, use the recorded signing date and
# handwritten image in those boxes instead of duplicating the typed value.
SIGNED_ANSWER_FIELDS_TO_SKIP = {
    "1002": {"valuesMainApplicantDate", "parentDeclarationDate", "childDeclarationDate"},
    "1023": {"applicantSignatureName", "declarationDate", "otherAdultSignatures"},
    "1229": {"parent1SignatureDate", "parent2SignatureDate"},
    "40": {"sponsorshipUndertaking", "sponsorSignatureDate", "biometricsSignatureDate", "partnerApproval", "partnerApprovalDate"},
    "80": {"applicantSignature"},
    "888": {"witnessSignature", "witnessSignatureDate"},
    "956a": {"yourDeclaration", "yourDeclarationDate", "recipientDeclaration", "recipientDeclarationDate", "otherSignatures"},
}

_INDEXES_READY = False
_INDEXES_LOCK = threading.Lock()


class CreateSigningLink(BaseModel):
    formType: str = Field(min_length=1, max_length=20)
    clientName: str = Field(min_length=1, max_length=120)
    clientEmail: str = Field(min_length=3, max_length=254)


class FormAnswers(BaseModel):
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


class ClientSignatureInput(BaseModel):
    key: str = Field(min_length=1, max_length=40)
    name: str = Field(default="", max_length=120)
    signature: str | None = Field(default=None, max_length=3_000_000)
    confirmed: bool = False


class CompleteClientForm(FormAnswers):
    complete: bool = False
    clientSignature: str | None = Field(default=None, max_length=3_000_000)
    clientName: str | None = Field(default=None, max_length=120)
    clientConfirmed: bool = False
    clientSignatures: list[ClientSignatureInput] = Field(default_factory=list, max_length=6)


class CountersignForm(BaseModel):
    consultantSignature: str = Field(min_length=30, max_length=3_000_000)
    consultantName: str = Field(min_length=1, max_length=120)
    consultantConfirmed: bool = False


class SaveInternalForm(FormAnswers):
    formType: str = Field(min_length=1, max_length=20)
    clientName: str = Field(min_length=1, max_length=120)
    clientEmail: str = Field(default="", max_length=254)


def _now():
    return datetime.now(timezone.utc)


def _as_utc(value):
    """Normalize MongoDB's naive UTC datetimes before comparing with aware UTC."""
    if not isinstance(value, datetime):
        return datetime.min.replace(tzinfo=timezone.utc)
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _iso(value):
    if not isinstance(value, datetime):
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat()


def _ensure_indexes():
    global _INDEXES_READY
    if _INDEXES_READY:
        return
    with _INDEXES_LOCK:
        if _INDEXES_READY:
            return
        db.impFormSignings.create_index("tokenHash", unique=True)
        db.impFormSignings.create_index([("branchId", 1), ("createdAt", -1)])
        db.impFormSignings.create_index([("clientEmailNormalized", 1), ("formType", 1), ("status", 1)])
        _INDEXES_READY = True


def _read_token(authorization: str | None):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=404, detail="This signing link is invalid or unavailable.")
    token = authorization[7:].strip()
    if not TOKEN_PATTERN.fullmatch(token):
        raise HTTPException(status_code=404, detail="This signing link is invalid or unavailable.")
    return token


def _public_signing(authorization: str | None):
    token_hash = hashlib.sha256(_read_token(authorization).encode("ascii")).hexdigest()
    record = db.impFormSignings.find_one({"tokenHash": token_hash})
    if not record or record.get("status") != "open" or _as_utc(record.get("expiresAt")) <= _now():
        raise HTTPException(status_code=410, detail="This signing link has expired or has already been submitted.")
    if record.get("formType") not in FORM_CATALOG:
        raise HTTPException(status_code=410, detail="This form is no longer available.")
    return record


def _scope_query(user: dict):
    if user.get("role") == "CEO" or user.get("systemRole") == "MASTER_ADMIN":
        return {}
    active_branch = user.get("activeBranchId")
    if active_branch:
        branch_ids = [str(active_branch)]
        if ObjectId.is_valid(str(active_branch)):
            branch_ids.append(ObjectId(str(active_branch)))
        return {"branchId": {"$in": branch_ids}}
    assigned = user.get("assignedBranchIds") or []
    branch_ids = []
    for branch_id in assigned:
        branch_ids.append(str(branch_id))
        if ObjectId.is_valid(str(branch_id)):
            branch_ids.append(ObjectId(str(branch_id)))
    if branch_ids:
        return {"branchId": {"$in": branch_ids}}
    user_id = user.get("_id")
    return {"createdBy": {"$in": [user_id, str(user_id)]}}


def _find_submission(submission_id: str, user: dict):
    if not ObjectId.is_valid(submission_id):
        raise HTTPException(status_code=404, detail="IMP Form signing record not found.")
    record = db.impFormSignings.find_one({"_id": ObjectId(submission_id), **_scope_query(user)})
    if not record:
        raise HTTPException(status_code=404, detail="IMP Form signing record not found.")
    return record


def _normalize_signature(data_url: str | None, label: str) -> str:
    match = re.fullmatch(r"data:image/(png|jpeg);base64,([A-Za-z0-9+/=\r\n]+)", str(data_url or ""))
    if not match:
        raise HTTPException(status_code=400, detail=f"{label} must be a PNG or JPG signature image.")
    try:
        image_bytes = base64.b64decode(match.group(2), validate=True)
        if not image_bytes or len(image_bytes) > 2 * 1024 * 1024:
            raise ValueError("image size")
        with Image.open(io.BytesIO(image_bytes)) as image:
            if image.format not in {"PNG", "JPEG"} or image.width < 2 or image.height < 2 or image.width * image.height > 16_000_000:
                raise ValueError("image dimensions")
            image.verify()
        with Image.open(io.BytesIO(image_bytes)) as image:
            normalized = image.convert("RGBA")
        alpha = normalized.getchannel("A")
        if alpha.getextrema() == (255, 255):
            grayscale = normalized.convert("RGB").convert("L")
            normalized.putalpha(grayscale.point(lambda shade: 0 if shade >= 248 else 255))
        bounds = normalized.getchannel("A").getbbox()
        if not bounds:
            raise ValueError("empty signature")
        left, top, right, bottom = bounds
        normalized = normalized.crop((max(0, left - 12), max(0, top - 12), min(normalized.width, right + 12), min(normalized.height, bottom + 12)))
        output = io.BytesIO()
        normalized.save(output, format="PNG", optimize=True)
        return base64.b64encode(output.getvalue()).decode("ascii")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"{label} is not a valid PNG or JPG image.") from exc


def _public_signature_fields(form_type: str) -> list[dict[str, Any]]:
    return [
        {
            "key": item["key"],
            "label": item["label"],
            "required": bool(item.get("required")),
            "nameFields": item.get("nameFields", []),
            "sameNameAs": item.get("sameNameAs"),
            "nameWhen": item.get("nameWhen"),
        }
        for item in SIGNATURE_LAYOUTS.get(form_type, [])
    ]


def _collect_client_signatures(form_type: str, payload: CompleteClientForm, now: datetime) -> dict[str, Any]:
    layout = SIGNATURE_LAYOUTS.get(form_type, [])
    if not layout:
        raise HTTPException(status_code=400, detail="No signature fields are configured for this form.")

    signer_values: dict[str, dict[str, str]] = {}
    if payload.clientSignatures:
        by_key = {item["key"]: item for item in layout}
        supplied: dict[str, ClientSignatureInput] = {}
        for item in payload.clientSignatures:
            if item.key not in by_key:
                raise HTTPException(status_code=400, detail="This form contains an unknown signer.")
            if item.key in supplied:
                raise HTTPException(status_code=400, detail="A signer was submitted more than once.")
            supplied[item.key] = item

        for item in layout:
            signer = supplied.get(item["key"])
            name = str(signer.name or "").strip()[:120] if signer else ""
            signature = str(signer.signature or "").strip() if signer else ""
            active = bool(item.get("required") or name or signature)
            if not active:
                continue
            if not name:
                raise HTTPException(status_code=400, detail=f"Enter the name for {item['label']}.")
            if not signature:
                raise HTTPException(status_code=400, detail=f"Add the signature for {item['label']}.")
            if not signer or not signer.confirmed:
                raise HTTPException(status_code=400, detail=f"Confirm the signature for {item['label']}.")
            signer_values[item["key"]] = {
                "name": name,
                "signature": _normalize_signature(signature, f"{item['label']} signature"),
                "signedAt": now.isoformat(),
            }
    else:
        if not payload.clientConfirmed:
            raise HTTPException(status_code=400, detail="Confirm the client signature declaration before submitting this form.")
        primary = next((item for item in layout if item.get("required")), layout[0])
        client_name = str(payload.clientName or "").strip()[:120]
        if not client_name:
            raise HTTPException(status_code=400, detail="Enter the client's full name before signing.")
        signer_values[primary["key"]] = {
            "name": client_name,
            "signature": _normalize_signature(payload.clientSignature, f"{primary['label']} signature"),
            "signedAt": now.isoformat(),
        }

    primary = next((item for item in layout if item.get("required")), layout[0])
    primary_signature = signer_values.get(primary["key"])
    if not primary_signature:
        raise HTTPException(status_code=400, detail=f"Add the signature for {primary['label']}.")
    return {
        "clientSignature": primary_signature["signature"],
        "clientName": primary_signature["name"],
        "clientSignedAt": now.isoformat(),
        "clientSignatures": signer_values,
    }


def _overlay_client_signatures(reader: PdfReader, form_type: str, signing: dict) -> None:
    targets = SIGNATURE_LAYOUTS.get(form_type, [])
    signer_values = signing.get("clientSignatures") or {}
    overlays: dict[int, tuple[io.BytesIO, Any]] = {}
    for index, target in enumerate(targets):
        signer = signer_values.get(target["key"], {})
        signature_b64 = signer.get("signature") if isinstance(signer, dict) else None
        if not signature_b64 and index == 0:
            signature_b64 = signing.get("clientSignature")
            signer = {"signedAt": signing.get("clientSignedAt")}
        if not signature_b64:
            continue

        page_number = target["page"]
        page = reader.pages[page_number]
        page_width = float(page.mediabox.width)
        page_height = float(page.mediabox.height)
        if page_number not in overlays:
            overlay_bytes = io.BytesIO()
            overlays[page_number] = (overlay_bytes, canvas.Canvas(overlay_bytes, pagesize=(page_width, page_height)))
        _overlay_bytes, overlay = overlays[page_number]

        signature_bytes = base64.b64decode(signature_b64, validate=True)
        with Image.open(io.BytesIO(signature_bytes)) as signature_image:
            image_width, image_height = signature_image.size

        x, top, box_width, box_height = target["box"]
        inner_width = max(1, box_width - 12)
        inner_height = max(1, box_height - 10)
        scale = min(inner_width / max(1, image_width), inner_height / max(1, image_height))
        draw_width, draw_height = image_width * scale, image_height * scale
        draw_x = x + (box_width - draw_width) / 2
        draw_y = page_height - top - box_height + (box_height - draw_height) / 2
        overlay.drawImage(
            ImageReader(io.BytesIO(signature_bytes)),
            draw_x,
            draw_y,
            width=draw_width,
            height=draw_height,
            mask="auto",
        )

        signed_at = str((signer or {}).get("signedAt") or signing.get("clientSignedAt") or "")
        try:
            signed_date = datetime.fromisoformat(signed_at.replace("Z", "+00:00"))
            date_text = signed_date.strftime("%d / %m / %Y")
            if target.get("date"):
                date_x, date_top, _date_width, date_height = target["date"]
                overlay.setFillColorRGB(0.06, 0.18, 0.32)
                overlay.setFont("Helvetica", 7.5)
                overlay.drawString(date_x + 4, page_height - date_top - date_height + 4.5, date_text)
        except (TypeError, ValueError):
            pass

    for page_number, (overlay_bytes, overlay) in overlays.items():
        overlay.save()
        overlay_bytes.seek(0)
        reader.pages[page_number].merge_page(PdfReader(overlay_bytes).pages[0])


def _signed_pdf(pdf_bytes: bytes, form_type: str, signing: dict | None):
    if not signing or not signing.get("clientSignature"):
        return pdf_bytes
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        _overlay_client_signatures(reader, form_type, signing)
        writer = PdfWriter()
        writer.append_pages_from_reader(reader)
        output = io.BytesIO()
        writer.write(output)
        return output.getvalue()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail="The signed form PDF could not be prepared. Please retry or contact your representative.") from exc


def _pdf_response(form_type: str, answers: dict, signing: dict | None = None):
    try:
        pdf_answers = dict(answers)
        if signing and signing.get("clientSignature"):
            for field_name in SIGNED_ANSWER_FIELDS_TO_SKIP.get(form_type, set()):
                pdf_answers.pop(field_name, None)
        pdf_bytes = fill_official_immigration_pdf(form_type, pdf_answers)
        pdf_bytes = _signed_pdf(pdf_bytes, form_type, signing)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail="The official PDF could not be generated. Please contact your representative.") from exc
    filename = f"Form-{form_type}-signed.pdf" if signing and signing.get("consultantSignature") else f"Form-{form_type}-client-signed.pdf" if signing else f"Form-{form_type}-filled.pdf"
    return Response(content=pdf_bytes, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store, private", "Pragma": "no-cache"})


@router.post("")
def create_signing_link(payload: CreateSigningLink, response: Response, current_user=Depends(get_current_user), _rl=Depends(limiter.limit(20, 3600))):
    response.headers["Cache-Control"] = "no-store, private"
    if payload.formType not in FORM_CATALOG:
        raise HTTPException(status_code=400, detail="This IMP Form is not available for signing.")
    client_name = payload.clientName.strip()
    client_email = payload.clientEmail.strip()
    if not client_name:
        raise HTTPException(status_code=400, detail="Enter the client's full name.")
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", client_email):
        raise HTTPException(status_code=400, detail="Enter a valid client email address.")
    _fernet()
    _ensure_indexes()
    now = _now()
    public_app_url = os.environ.get("PUBLIC_APP_URL", "https://crm.pangaeapathways.com").strip().rstrip("/")
    if not re.fullmatch(r"https?://[A-Za-z0-9.-]+(?::\d{1,5})?", public_app_url):
        raise HTTPException(status_code=503, detail="The public CRM link URL is not configured correctly.")
    branch_id = current_user.get("activeBranchId") or current_user.get("branchId")
    if branch_id and not isinstance(branch_id, ObjectId) and ObjectId.is_valid(str(branch_id)):
        branch_id = ObjectId(str(branch_id))
    normalized_email = client_email.casefold()
    db.impFormSignings.update_many(
        {"branchId": branch_id, "clientEmailNormalized": normalized_email, "formType": payload.formType, "status": "open"},
        {"$set": {"status": "revoked", "revokedAt": now, "updatedAt": now}},
    )
    token = secrets.token_urlsafe(32)
    expires_at = now + timedelta(days=SHARE_EXPIRY_DAYS)
    db.impFormSignings.insert_one({
        "formType": payload.formType,
        "clientName": client_name[:120],
        "clientEmail": client_email,
        "clientEmailNormalized": normalized_email,
        "tokenHash": hashlib.sha256(token.encode("ascii")).hexdigest(),
        "status": "open",
        "answersEncrypted": _encrypt_answers({}),
        "answerCount": 0,
        "createdBy": current_user["_id"],
        "createdByName": str(current_user.get("name") or "Pangaea Pathways")[:120],
        "branchId": branch_id,
        "createdAt": now,
        "updatedAt": now,
        "expiresAt": expires_at,
    })
    share_url = f"{public_app_url}/shared/forms#{token}"
    form = FORM_CATALOG[payload.formType]
    safe_name = escape(client_name[:120])
    safe_url = share_url.replace("&", "&amp;").replace('"', "&quot;")
    html = (
        f"<p>Dear {safe_name},</p>"
        f"<p>Pangaea Pathways has shared <strong>{form['title']}</strong> with you. Open the private link, complete the form, review it and add your electronic signature:</p>"
        f'<p><a href="{safe_url}">Open and sign your form</a></p>'
        f"<p>The link expires in {SHARE_EXPIRY_DAYS} days. After your signature, a Pangaea representative will countersign and the completed PDF will be available to the team in IMP Forms.</p>"
        "<p>This CRM form is a working copy and does not submit an application to Home Affairs.</p>"
        "<p>Regards,<br><strong>Pangaea Pathways</strong></p>"
    )
    text = (
        f"Dear {client_name},\n\nPangaea Pathways has shared {form['title']} with you. Open the private link, complete the form, review it and add your electronic signature:\n"
        f"{share_url}\n\nThis link expires in {SHARE_EXPIRY_DAYS} days. After your signature, a Pangaea representative will countersign. This is a CRM working copy and does not submit an application to Home Affairs.\n\nRegards,\nPangaea Pathways"
    )
    email_sent, email_message = send_reminder_email(client_email, f"Complete and sign {form['title']} - Pangaea Pathways", html, text)
    return {"token": token, "formType": payload.formType, "expiresAt": expires_at.isoformat(), "expiryDays": SHARE_EXPIRY_DAYS, "shareUrl": share_url, "emailSent": email_sent, "emailRecipient": client_email, "emailMessage": email_message}


@router.get("/public")
def get_public_signing(response: Response, authorization: str | None = Header(default=None), _rl=Depends(limiter.limit(600, 60))):
    response.headers["Cache-Control"] = "no-store, private"
    record = _public_signing(authorization)
    form = FORM_CATALOG[record["formType"]]
    return {"formType": record["formType"], "title": form["title"], "description": form["description"], "status": "open", "clientName": record.get("clientName") or "Client", "answers": _decrypt_answers(record.get("answersEncrypted", "")), "signatureFields": _public_signature_fields(record["formType"]), "expiresAt": _iso(record.get("expiresAt"))}


@router.put("/public/{form_type}")
def save_public_signing(form_type: str, payload: CompleteClientForm, response: Response, authorization: str | None = Header(default=None), _rl=Depends(limiter.limit(180, 300))):
    response.headers["Cache-Control"] = "no-store, private"
    if form_type not in FORM_CATALOG:
        raise HTTPException(status_code=404, detail="This signing link is invalid or unavailable.")
    record = _public_signing(authorization)
    if record["formType"] != form_type:
        raise HTTPException(status_code=404, detail="This signing link is invalid or unavailable.")
    now = _now()
    fields = {"answersEncrypted": _encrypt_answers(payload.answers), "answerCount": _answer_count(payload.answers), "updatedAt": now}
    if payload.complete:
        signatures = _collect_client_signatures(form_type, payload, now)
        fields.update({"status": "pending_owner", "submittedAt": now, "clientSignedAt": now, "clientSignerName": signatures["clientName"], "signaturesEncrypted": _encrypt_answers(signatures)})
    result = db.impFormSignings.update_one({"_id": record["_id"], "status": "open", "expiresAt": {"$gt": now}}, {"$set": fields})
    if result.modified_count != 1:
        raise HTTPException(status_code=410, detail="This signing link has expired or has already been submitted.")
    return {"status": "pending_owner" if payload.complete else "saved", "savedAt": now.isoformat()}


@router.get("/public/{form_type}/pdf")
def download_public_signing_pdf(form_type: str, response: Response, authorization: str | None = Header(default=None), _rl=Depends(limiter.limit(60, 60))):
    response.headers["Cache-Control"] = "no-store, private"
    if form_type not in FORM_CATALOG:
        raise HTTPException(status_code=404, detail="This signing link is invalid or unavailable.")
    token_hash = hashlib.sha256(_read_token(authorization).encode("ascii")).hexdigest()
    record = db.impFormSignings.find_one({"tokenHash": token_hash, "formType": form_type})
    if not record or record.get("status") not in {"open", "pending_owner", "completed"} or _as_utc(record.get("expiresAt")) <= _now():
        raise HTTPException(status_code=410, detail="This signing link has expired or is no longer available.")
    answers = _decrypt_answers(record.get("answersEncrypted", ""))
    signatures = _decrypt_answers(record["signaturesEncrypted"]) if record.get("signaturesEncrypted") else None
    return _pdf_response(form_type, answers, signatures)


@router.post("/pdf/{form_type}")
def download_working_form_pdf(form_type: str, payload: FormAnswers, response: Response, current_user=Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store, private"
    if form_type not in FORM_CATALOG:
        raise HTTPException(status_code=404, detail="This IMP Form is not available.")
    return _pdf_response(form_type, payload.answers)


@router.post("/submissions")
def save_internal_submission(payload: SaveInternalForm, response: Response, current_user=Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store, private"
    if payload.formType not in FORM_CATALOG:
        raise HTTPException(status_code=400, detail="This IMP Form is not available for saving.")
    client_name = payload.clientName.strip()
    client_email = payload.clientEmail.strip()
    if not client_name:
        raise HTTPException(status_code=400, detail="Enter the client's full name.")
    if client_email and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", client_email):
        raise HTTPException(status_code=400, detail="Enter a valid client email address.")
    if _answer_count(payload.answers) == 0:
        raise HTTPException(status_code=400, detail="Enter at least one answer before saving this form.")
    _fernet()
    branch_id = current_user.get("activeBranchId") or current_user.get("branchId")
    if branch_id and not isinstance(branch_id, ObjectId) and ObjectId.is_valid(str(branch_id)):
        branch_id = ObjectId(str(branch_id))
    now = _now()
    result = db.impFormSignings.insert_one({
        "formType": payload.formType,
        "clientName": client_name[:120],
        "clientEmail": client_email,
        "clientEmailNormalized": client_email.casefold(),
        "tokenHash": hashlib.sha256(secrets.token_urlsafe(32).encode("ascii")).hexdigest(),
        "status": "saved",
        "source": "staff",
        "answersEncrypted": _encrypt_answers(payload.answers),
        "answerCount": _answer_count(payload.answers),
        "createdBy": current_user["_id"],
        "createdByName": str(current_user.get("name") or "Pangaea Pathways")[:120],
        "branchId": branch_id,
        "createdAt": now,
        "updatedAt": now,
    })
    return {"id": str(result.inserted_id), "status": "saved", "savedAt": now.isoformat()}


@router.get("/submissions")
def list_signings(response: Response, current_user=Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store, private"
    now = _now()
    rows = []
    for record in db.impFormSignings.find(_scope_query(current_user), {"tokenHash": 0, "answersEncrypted": 0, "signaturesEncrypted": 0}).sort("createdAt", -1).limit(500):
        status = record.get("status", "open")
        if status == "open" and _as_utc(record.get("expiresAt")) <= now:
            status = "expired"
        form = FORM_CATALOG.get(record.get("formType"), {})
        rows.append({"id": str(record["_id"]), "clientName": record.get("clientName") or "Client", "clientEmail": record.get("clientEmail") or "", "formType": record.get("formType"), "formTitle": form.get("title", "IMP Form"), "status": status, "source": record.get("source", "client"), "answerCount": int(record.get("answerCount") or 0), "createdAt": _iso(record.get("createdAt")), "updatedAt": _iso(record.get("updatedAt")), "submittedAt": _iso(record.get("submittedAt")), "expiresAt": _iso(record.get("expiresAt")), "clientSignedAt": _iso(record.get("clientSignedAt")), "clientSignerName": record.get("clientSignerName"), "consultantSignedAt": _iso(record.get("consultantSignedAt")), "consultantSignerName": record.get("consultantSignerName")})
    return rows


@router.get("/submissions/{submission_id}")
def get_signing_submission(submission_id: str, response: Response, current_user=Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store, private"
    record = _find_submission(submission_id, current_user)
    form = FORM_CATALOG.get(record.get("formType"), {})
    try:
        answers = _decrypt_answers(record.get("answersEncrypted", ""))
    except HTTPException:
        answers = {}
    status = record.get("status", "open")
    if status == "open" and _as_utc(record.get("expiresAt")) <= _now():
        status = "expired"
    return {"id": str(record["_id"]), "clientName": record.get("clientName") or "Client", "clientEmail": record.get("clientEmail") or "", "formType": record.get("formType"), "formTitle": form.get("title", "IMP Form"), "status": status, "source": record.get("source", "client"), "answers": answers, "createdAt": _iso(record.get("createdAt")), "updatedAt": _iso(record.get("updatedAt")), "submittedAt": _iso(record.get("submittedAt")), "expiresAt": _iso(record.get("expiresAt")), "clientSignedAt": _iso(record.get("clientSignedAt")), "clientSignerName": record.get("clientSignerName"), "consultantSignedAt": _iso(record.get("consultantSignedAt")), "consultantSignerName": record.get("consultantSignerName")}


@router.get("/submissions/{submission_id}/pdf")
def download_signing_submission_pdf(submission_id: str, response: Response, current_user=Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store, private"
    record = _find_submission(submission_id, current_user)
    answers = _decrypt_answers(record.get("answersEncrypted", ""))
    signatures = _decrypt_answers(record["signaturesEncrypted"]) if record.get("signaturesEncrypted") else None
    return _pdf_response(record["formType"], answers, signatures)


@router.post("/submissions/{submission_id}/countersign")
def countersign_submission(submission_id: str, payload: CountersignForm, response: Response, current_user=Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store, private"
    record = _find_submission(submission_id, current_user)
    if record.get("status") != "pending_owner":
        raise HTTPException(status_code=409, detail="A client-signed form is required before countersigning.")
    if not payload.consultantConfirmed:
        raise HTTPException(status_code=400, detail="Confirm you are authorised to countersign this form.")
    try:
        signatures = _decrypt_answers(record.get("signaturesEncrypted", ""))
    except HTTPException as exc:
        raise HTTPException(status_code=503, detail="The client signature could not be recovered with the configured form-storage key.") from exc
    if not signatures.get("clientSignature"):
        raise HTTPException(status_code=409, detail="The client signature is missing. Ask them to sign again.")
    consultant_name = str(payload.consultantName or current_user.get("name") or "Pangaea Pathways").strip()[:120]
    now = _now()
    signatures.update({"consultantSignature": _normalize_signature(payload.consultantSignature, "Pangaea representative signature"), "consultantName": consultant_name, "consultantSignedAt": now.isoformat()})
    result = db.impFormSignings.update_one({"_id": record["_id"], "status": "pending_owner"}, {"$set": {"signaturesEncrypted": _encrypt_answers(signatures), "status": "completed", "consultantSignedAt": now, "consultantSignerName": consultant_name, "updatedAt": now}})
    if result.modified_count != 1:
        raise HTTPException(status_code=409, detail="This form has already been countersigned. Refresh to see the latest status.")
    return {"status": "completed", "consultantSignedAt": now.isoformat(), "consultantSignerName": consultant_name}


@router.patch("/submissions/{submission_id}/revoke")
def revoke_signing_link(submission_id: str, response: Response, current_user=Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store, private"
    record = _find_submission(submission_id, current_user)
    if record.get("status") != "open":
        raise HTTPException(status_code=409, detail="Only an unsigned link can be revoked.")
    now = _now()
    result = db.impFormSignings.update_one({"_id": record["_id"], "status": "open"}, {"$set": {"status": "revoked", "revokedAt": now, "updatedAt": now}})
    if result.modified_count != 1:
        raise HTTPException(status_code=409, detail="This link has already changed status. Refresh the page.")
    return {"status": "revoked"}
