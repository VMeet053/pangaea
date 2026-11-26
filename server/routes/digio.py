import base64
from html import escape
import io
import os
import re
import time
from datetime import datetime, timezone

import requests
import gridfs
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from pypdf import PdfReader, PdfWriter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from PIL import Image

from middleware.auth import get_current_user, get_lead_scope_query
from utils.db import db
from routes.documents import agreement_bytes
from utils.agreements import generate_agreement, signature_coordinates
from utils.email_utils import send_reminder_email
from utils.lead_email import registered_email

router = APIRouter(prefix="/api/digio", tags=["digio"])
CATEGORIES = {"client": "Client Agreement", "payment": "Payment Agreement"}


def _config():
    client_id = (os.environ.get("DIGIO_CLIENT_ID") or "").strip()
    secret = (os.environ.get("DIGIO_CLIENT_SECRET") or "").strip()
    if not client_id or not secret:
        raise HTTPException(status_code=503, detail="Digio credentials are not configured.")
    environment = os.environ.get("DIGIO_ENV", "sandbox").strip().lower()
    if environment not in ("sandbox", "production"):
        raise HTTPException(status_code=500, detail="Invalid Digio environment.")
    base = "https://ext.digio.in:444" if environment == "sandbox" else "https://api.digio.in"
    return base, (client_id, secret), environment


def _lead(lead_id, user):
    if not ObjectId.is_valid(lead_id):
        raise HTTPException(status_code=400, detail="Invalid lead ID.")
    query = {"_id": ObjectId(lead_id), **get_lead_scope_query(user)}
    lead = db.leads.find_one(query)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found.")
    return lead


def _document(lead, kind):
    if kind not in CATEGORIES:
        raise HTTPException(status_code=404, detail="Unknown agreement.")
    doc = db.documents.find_one(
        {"leadId": lead["_id"], "category": CATEGORIES[kind],
         "sourceDigioId": {"$exists": False}, "sourceAgreementId": {"$exists": False}},
        sort=[("uploadedAt", -1)],
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Save the filled agreement before signing.")
    return doc, agreement_bytes(doc)


def _client_address_country(lead):
    addresses = [address for address in (lead.get("addresses") or []) if isinstance(address, dict)]
    address = next((item for item in addresses if item.get("isDefault")), None)
    address = address or next((item for item in addresses if item.get("isPreferred")), None)
    address = address or (addresses[0] if addresses else {})
    return str(address.get("country") or lead.get("addressCountry") or lead.get("country") or "").strip()


def _is_india_country(country):
    normalized = re.sub(r"[^a-z]", "", str(country or "").casefold())
    return normalized in {"india", "ind", "in", "republicofindia"}


def _decode_signature_image(data_url, label):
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
        padding = 12
        normalized = normalized.crop((max(0, left - padding), max(0, top - padding), min(normalized.width, right + padding), min(normalized.height, bottom + padding)))
        normalized_bytes = io.BytesIO()
        normalized.save(normalized_bytes, format="PNG", optimize=True)
        return normalized_bytes.getvalue()
    except Exception:
        raise HTTPException(status_code=400, detail=f"{label} is not a valid PNG or JPG image.")


def _clamp(value, minimum, maximum, default):
    try:
        value = float(value)
    except (TypeError, ValueError):
        value = default
    return max(minimum, min(maximum, value))


def _stamp_manual_signatures(kind, pdf_bytes, client_signature, consultant_signature, client_placement, consultant_placement):
    reader = PdfReader(io.BytesIO(pdf_bytes))
    if not reader.pages:
        raise HTTPException(status_code=400, detail="The agreement PDF has no pages.")
    try:
        coordinates = signature_coordinates(kind, pdf_bytes, "manual-client", "manual-consultant")
    except ValueError:
        raise HTTPException(status_code=400, detail="Cannot place signatures in this PDF. Generate the latest agreement and retry.")

    writer = PdfWriter()
    writer.clone_document_from_reader(reader)
    for signer_key, signature_bytes, placement in (
        ("manual-client", client_signature, client_placement),
        ("manual-consultant", consultant_signature, consultant_placement),
    ):
        page_number = int(next(iter(coordinates[signer_key])))
        rect = coordinates[signer_key][str(page_number)][0]
        page = writer.pages[page_number - 1]
        page_width = float(page.mediabox.width)
        page_height = float(page.mediabox.height)
        box_width = rect["urx"] - rect["llx"]
        box_height = rect["ury"] - rect["lly"]
        scale = _clamp(placement.get("scale"), 0.5, 1.5, 1.0)
        offset_x = _clamp(placement.get("xOffset"), -18, 18, 0)
        offset_y = _clamp(placement.get("yOffset"), -18, 18, 0)
        image = ImageReader(io.BytesIO(signature_bytes))
        image_width, image_height = image.getSize()
        # Use a consistent baseline fit, then apply the requested size factor.
        # The old calculation capped the slider at 110%, so the visible change
        # was minimal for signatures constrained by the PDF's short signature box.
        aspect_ratio = image_width / image_height
        fit_width = min(box_width * 0.92, box_height * 0.92 * aspect_ratio)
        fit_height = fit_width / aspect_ratio
        draw_width = fit_width * scale
        draw_height = fit_height * scale
        # Keep the scaled signature fully inside the designated signature area.
        fit_limit = min(1.0, box_width * 0.96 / draw_width, box_height * 0.92 / draw_height)
        draw_width *= fit_limit
        draw_height *= fit_limit
        x = rect["llx"] + (box_width - draw_width) / 2 + offset_x
        y = rect["lly"] + (box_height - draw_height) / 2 + offset_y
        x = max(rect["llx"], min(x, rect["urx"] - draw_width))
        y = max(rect["lly"], min(y, rect["ury"] - draw_height))

        overlay = io.BytesIO()
        layer = canvas.Canvas(overlay, pagesize=(page_width, page_height))
        layer.drawImage(image, x, y, width=draw_width, height=draw_height, mask="auto")
        layer.save()
        overlay.seek(0)
        page.merge_page(PdfReader(overlay).pages[0])

    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def _signing_contact(lead):
    phones = [p for p in (lead.get("phoneNumbers") or []) if p.get("contactNumber")]
    preferred = next((p for p in phones if p.get("isPreferred")), phones[0] if phones else {})
    number = str(preferred.get("contactNumber") or lead.get("phone") or "").strip()
    code = str(preferred.get("contactCode") or lead.get("contactCode") or "").strip()
    digits = re.sub(r"\D", "", number)
    if number.startswith("+") or number.startswith("00"):
        international = digits[2:] if number.startswith("00") else digits
        indian = international.startswith("91") and len(international) == 12
    elif code:
        indian = re.sub(r"\D", "", code).removeprefix("00") == "91"
    else:
        # Older CRM records stored Indian mobile numbers without a prefix.
        indian = bool(re.fullmatch(r"[6-9]\d{9}|91[6-9]\d{9}", digits))
        if not indian:
            raise HTTPException(status_code=400, detail="Add a client phone number with its country code before signing.")
    if not 7 <= len(digits) <= 15:
        raise HTTPException(status_code=400, detail="Add a valid client phone number before signing.")
    emails = [e for e in (lead.get("emailAddresses") or []) if e.get("emailAddress")]
    preferred_email = next((e for e in emails if e.get("isPreferred")), emails[0] if emails else {})
    email = (preferred_email.get("emailAddress") or lead.get("email") or "").strip()
    sign_type = "aadhaar" if indian else "electronic"
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=400, detail="Add a valid client email address so Digio can send the signing link.")
    return sign_type, email


def _digio_request(method, path, *, operation="the request", **kwargs):
    base, auth, environment = _config()
    retryable_get = method.upper() == "GET"
    retryable_statuses = {409, 425, 429, 500, 502, 503, 504}
    response = None
    for attempt in range(2 if retryable_get else 1):
        try:
            response = requests.request(method, base + path, auth=auth, timeout=25, **kwargs)
        except requests.RequestException:
            if retryable_get and attempt == 0:
                time.sleep(0.4)
                continue
            raise HTTPException(status_code=502, detail=f"Could not reach Digio during {operation}.")
        if retryable_get and attempt == 0 and response.status_code in retryable_statuses:
            time.sleep(0.4)
            continue
        break
    if not response.ok:
        # Provider responses can contain account details. Do not relay them to the browser.
        # Expose only structured error codes and Digio exception references, never messages.
        diagnostic = ""
        try:
            error = response.json()
        except ValueError:
            error = {}
        if isinstance(error, dict):
            code = error.get("code")
            reference = error.get("details")
            if isinstance(code, str) and re.fullmatch(r"[A-Z][A-Z0-9_]{2,79}", code):
                diagnostic += f" Provider code: {code}."
            if isinstance(reference, str) and re.fullmatch(r"EX[A-Za-z0-9]{6,64}", reference):
                diagnostic += f" Support reference: {reference}."
            if code == "INVALID_API_CREDENTIALS":
                raise HTTPException(status_code=502, detail=(
                    f"Digio {environment} rejected the API credentials. "
                    "Set DIGIO_CLIENT_ID and DIGIO_CLIENT_SECRET from the same Digio API key pair, "
                    "and set DIGIO_ENV to that key pair's environment (sandbox or production). "
                    "On Vercel, update the variables for the deployment's environment and redeploy; "
                    "locally, update server/.env and restart the backend."
                    + diagnostic
                ))
            if code == "NOT_SUFFICIENT_ENTITLEMENTS":
                raise HTTPException(status_code=502, detail=(
                    f"Digio {environment} reports insufficient account entitlements for this request. "
                    "Contact Digio support with the reference below to identify and enable the "
                    "required entitlement for the requested Aadhaar/electronic signature methods."
                    + diagnostic
                ))
            if code == "INVALID_COORDINATES":
                raise HTTPException(status_code=502, detail=(
                    "Digio rejected the signature positions in this PDF. "
                    "Generate the latest agreement PDF and retry signing." + diagnostic
                ))
        if response.status_code in (401, 403):
            detail = (
                f"Digio {environment} denied API access during {operation} (HTTP {response.status_code}). "
                "Check that deployed DIGIO_ENV, DIGIO_CLIENT_ID and DIGIO_CLIENT_SECRET "
                "belong to the same Digio environment. If they match, ask Digio to verify "
                "Aadhaar eSign API access and any IP restrictions for this account."
            )
            raise HTTPException(status_code=502, detail=detail + diagnostic)
        raise HTTPException(status_code=502, detail=f"Digio rejected {operation} (HTTP {response.status_code})." + diagnostic)
    return response


class PrepareAgreementRequest(BaseModel):
    tokenAmount: str = ""
    tokenDueDate: str = ""
    visaGrantAmount: str = ""
    visaGrantDueDate: str = ""
    paymentCurrency: str = ""
    remainingAmount: str = ""
    remainingDueDate: str = ""
    regenerate: bool = False


class ManualAgreementSignRequest(BaseModel):
    clientSignature: str
    consultantSignature: str
    clientName: str = ""
    consultantName: str = ""
    clientConfirmed: bool = False
    consultantConfirmed: bool = False
    clientPlacement: dict = Field(default_factory=dict)
    consultantPlacement: dict = Field(default_factory=dict)


@router.post("/lead/{lead_id}/prepare")
def prepare_agreements(lead_id: str, payment: PrepareAgreementRequest, current_user=Depends(get_current_user)):
    lead = _lead(lead_id, current_user)
    payment_data = payment.model_dump(exclude={"regenerate"})
    db.leads.update_one({"_id": lead["_id"]}, {"$set": payment_data})
    data = {**lead, **payment_data}
    created = []
    preserved = []
    for kind, category in CATEGORIES.items():
        existing = db.documents.find_one(
            {"leadId": lead["_id"], "category": category, "gridFsId": {"$exists": True},
             "sourceDigioId": {"$exists": False}, "sourceAgreementId": {"$exists": False}},
            sort=[("uploadedAt", -1)],
        )
        manually_signed = (existing or {}).get("manualSigning", {}).get("status") == "completed"
        if existing and (not payment.regenerate or existing.get("digio") or manually_signed):
            preserved.append(category)
            continue
        filename = f"{kind}-agreement-{lead_id}.pdf"
        content = generate_agreement(kind, data)
        grid_id = gridfs.GridFS(db).put(content, filename=filename, content_type="application/pdf")
        document = {
            "leadId": lead["_id"], "name": category, "category": category,
            "originalFileName": filename, "gridFsId": grid_id,
            "uploadedAt": datetime.now(timezone.utc), "uploadedBy": ObjectId(current_user["_id"]),
        }
        if existing:
            db.documents.update_one({"_id": existing["_id"]}, {"$set": document})
        else:
            db.documents.insert_one(document)
        created.append(category)
    return {"created": created, "preserved": preserved}


@router.post("/lead/{lead_id}/{kind}/start")
def start_signing(lead_id: str, kind: str, current_user=Depends(get_current_user)):
    lead = _lead(lead_id, current_user)
    doc, pdf_bytes = _document(lead, kind)
    client_country = _client_address_country(lead)
    if client_country and not _is_india_country(client_country):
        return {"method": "manual", "manualRequired": True, "clientCountry": client_country}
    existing = doc.get("digio") or {}
    if existing.get("documentId") and str(existing.get("status") or "").casefold() != "not_found":
        return {"documentId": existing["documentId"], "identifier": existing.get("identifier"),
                "token": existing.get("accessToken"), "environment": _config()[2],
                "signType": existing.get("signType", "aadhaar"),
                "senderSignType": existing.get("senderSignType", "aadhaar"),
                "clientEmail": existing.get("identifier"),
                "senderEmail": existing.get("senderIdentifier"), "reused": True}

    sign_type, identifier = _signing_contact(lead)

    sender_identifier = (current_user.get("email") or "").strip()
    if not sender_identifier or "@" not in sender_identifier:
        raise HTTPException(status_code=400, detail="Add your email before sending an agreement for signing.")
    if sender_identifier.casefold() == identifier.casefold():
        raise HTTPException(status_code=400, detail="The client and sender must have different signing email addresses.")

    sender_country = str(current_user.get("signingCountry") or current_user.get("country") or "").strip()
    if not sender_country and current_user.get("branchId"):
        try:
            branch_id = current_user["branchId"]
            if ObjectId.is_valid(str(branch_id)):
                branch_id = ObjectId(str(branch_id))
            branch = db.branches.find_one({"_id": branch_id}, {"country": 1})
            sender_country = str((branch or {}).get("country") or "").strip()
        except Exception:
            sender_country = ""
    sender_country_code = re.sub(r"[^a-z]", "", sender_country.casefold())
    if not sender_country_code:
        raise HTTPException(status_code=400, detail="Set the CRM signer country in Profile before starting eSign.")
    sender_sign_type = "aadhaar" if sender_country_code in {"india", "in", "ind"} else "electronic"

    try:
        coordinates = signature_coordinates(kind, pdf_bytes, identifier, sender_identifier)
    except ValueError:
        raise HTTPException(status_code=400, detail="Cannot place signatures in this PDF. Generate the latest agreement and retry.")
    request_data = {
        "signers": [{
            "identifier": identifier,
            "name": lead.get("fullName") or "Client",
            "sign_type": sign_type,
            "reason": "Signing agreement with Pangaea Pathways",
        }, {
            "identifier": sender_identifier,
            "name": current_user.get("name") or "Pangaea Pathways",
            "sign_type": sender_sign_type,
            "reason": "Signing agreement on behalf of Pangaea Pathways",
        }],
        "display_on_page": "custom",
        "sign_coordinates": coordinates,
        "expire_in_days": 7,
        "notify_signers": True,
        "send_sign_link": True,
        "sequential": False,
        "generate_access_token": True,
        "file_name": doc["originalFileName"],
        "file_data": base64.b64encode(pdf_bytes).decode("ascii"),
    }
    response = _digio_request(
        "POST", "/v2/client/document/uploadpdf",
        operation="creation of the signing request",
        json=request_data,
    )
    result = response.json()
    document_id = result.get("id") or result.get("document_id")
    if not document_id or not re.fullmatch(r"DID[A-Za-z0-9]+", document_id):
        raise HTTPException(status_code=502, detail="Digio did not return a valid document ID.")
    access = result.get("access_token") or {}
    token = access.get("id") if isinstance(access, dict) else access
    db.documents.update_one({"_id": doc["_id"]}, {"$set": {"digio": {
        "documentId": document_id, "status": result.get("agreement_status") or "requested",
        "identifier": identifier, "accessToken": token,
        "senderIdentifier": sender_identifier, "senderUserId": str(current_user["_id"]),
        "signType": sign_type, "senderSignType": sender_sign_type,
        "senderCountry": sender_country, "createdAt": datetime.now(timezone.utc),
    }}})
    return {"documentId": document_id, "identifier": identifier, "token": token,
            "environment": _config()[2], "signType": sign_type,
            "senderSignType": sender_sign_type, "clientEmail": identifier,
            "senderEmail": sender_identifier, "reused": False}


@router.post("/lead/{lead_id}/{kind}/manual-sign")
def manually_sign_agreement(lead_id: str, kind: str, payload: ManualAgreementSignRequest, current_user=Depends(get_current_user)):
    lead = _lead(lead_id, current_user)
    client_country = _client_address_country(lead)
    if not client_country or _is_india_country(client_country):
        raise HTTPException(status_code=400, detail="Manual signatures are enabled for client addresses outside India.")
    if not payload.clientConfirmed or not payload.consultantConfirmed:
        raise HTTPException(status_code=400, detail="Confirm both authorised signatures before completing the agreement.")

    base_document, pdf_bytes = _document(lead, kind)
    existing_signed = db.documents.find_one({"leadId": lead["_id"], "sourceAgreementId": base_document["_id"]})
    if existing_signed and existing_signed.get("gridFsId"):
        return {
            "status": "completed", "signedDocumentId": str(existing_signed["_id"]),
            "signedDocumentName": existing_signed.get("originalFileName"), "reused": True,
        }
    client_signature = _decode_signature_image(payload.clientSignature, "Client signature")
    consultant_signature = _decode_signature_image(payload.consultantSignature, "Pangaea consultant signature")
    signed_pdf = _stamp_manual_signatures(
        kind, pdf_bytes, client_signature, consultant_signature,
        payload.clientPlacement, payload.consultantPlacement,
    )

    signed_name = f"signed-{kind}-agreement-{lead['_id']}-{int(time.time())}.pdf"
    grid_id = gridfs.GridFS(db).put(signed_pdf, filename=signed_name, content_type="application/pdf")
    signed_record = {
        "leadId": lead["_id"], "name": f"Signed {CATEGORIES[kind]}",
        "category": CATEGORIES[kind], "originalFileName": signed_name,
        "gridFsId": grid_id, "sourceAgreementId": base_document["_id"],
        "signatureMethod": "manual", "signatureNames": {
            "client": str(payload.clientName or lead.get("fullName") or "Client").strip()[:120],
            "consultant": str(payload.consultantName or current_user.get("name") or "Pangaea Pathways").strip()[:120],
        },
        "signedAt": datetime.now(timezone.utc),
        "uploadedAt": datetime.now(timezone.utc), "uploadedBy": ObjectId(current_user["_id"]),
    }
    signed_document_id = db.documents.insert_one(signed_record).inserted_id

    db.documents.update_one({"_id": base_document["_id"]}, {"$set": {
        "manualSigning": {
            "status": "completed", "signedDocumentId": signed_document_id,
            "signedAt": datetime.now(timezone.utc), "signedBy": ObjectId(current_user["_id"]),
            "clientName": signed_record["signatureNames"]["client"],
            "consultantName": signed_record["signatureNames"]["consultant"],
            "clientCountry": client_country,
        }
    }})
    return {"status": "completed", "signedDocumentId": str(signed_document_id), "signedDocumentName": signed_name}


@router.post("/lead/{lead_id}/{kind}/send-signed")
def email_signed_agreement(lead_id: str, kind: str, current_user=Depends(get_current_user)):
    lead = _lead(lead_id, current_user)
    base_document, _ = _document(lead, kind)
    signed_document = None

    manual_signed_id = (base_document.get("manualSigning") or {}).get("signedDocumentId")
    if manual_signed_id and ObjectId.is_valid(str(manual_signed_id)):
        signed_document = db.documents.find_one({
            "_id": ObjectId(str(manual_signed_id)), "leadId": lead["_id"],
            "category": CATEGORIES[kind], "sourceAgreementId": base_document["_id"],
            "gridFsId": {"$exists": True},
        })

    digio_document_id = (base_document.get("digio") or {}).get("documentId")
    if not signed_document and digio_document_id:
        signed_document = db.documents.find_one({
            "leadId": lead["_id"], "category": CATEGORIES[kind],
            "sourceDigioId": digio_document_id, "gridFsId": {"$exists": True},
        })

    if not signed_document:
        raise HTTPException(status_code=409, detail="This agreement does not have a saved signed PDF yet. Complete signing and refresh the agreement status first.")

    pdf_bytes = agreement_bytes(signed_document)
    if not pdf_bytes.lstrip(b"\xef\xbb\xbf \r\n\t").startswith(b"%PDF"):
        raise HTTPException(status_code=409, detail="The saved signed agreement is not a valid PDF.")

    recipient = registered_email(lead)
    agreement_name = CATEGORIES[kind]
    filename = signed_document.get("originalFileName") or f"signed-{kind}-agreement.pdf"
    client_name = escape(str(lead.get("fullName") or "Client"))
    safe_agreement_name = escape(agreement_name)
    html_content = (
        "<p>Dear " + client_name + ",</p>"
        "<p>Please find your signed " + safe_agreement_name + " attached.</p>"
        "<p>Regards,<br><strong>Pangaea Pathways</strong></p>"
    )
    text_content = (
        f"Dear {lead.get('fullName') or 'Client'},\n\n"
        f"Please find your signed {agreement_name} attached.\n\n"
        "Regards,\nPangaea Pathways"
    )
    attachment = [{"filename": filename, "content": base64.b64encode(pdf_bytes).decode("ascii")}]
    sent, message = send_reminder_email(
        recipient, f"Your signed {agreement_name} - Pangaea Pathways",
        html_content, text_content, attachments=attachment,
    )
    if not sent:
        raise HTTPException(status_code=502, detail=message)
    return {"message": "Signed agreement sent to the client.", "recipientEmail": recipient,
            "signedDocumentId": str(signed_document["_id"]), "agreement": agreement_name}


@router.post("/lead/{lead_id}/{kind}/sync")
def sync_signing(lead_id: str, kind: str, current_user=Depends(get_current_user)):
    lead = _lead(lead_id, current_user)
    doc, _ = _document(lead, kind)
    client_country = _client_address_country(lead)
    if client_country and not _is_india_country(client_country):
        raise HTTPException(status_code=400, detail="This client address uses manual signatures, not Digio.")
    document_id = (doc.get("digio") or {}).get("documentId")
    if not document_id or not re.fullmatch(r"DID[A-Za-z0-9]+", document_id):
        raise HTTPException(status_code=404, detail="No valid Digio signing request exists.")
    try:
        result = _digio_request(
            "GET", f"/v2/client/document/{document_id}", operation="the signing status check"
        ).json()
    except HTTPException as error:
        detail = str(error.detail)
        if error.status_code == 502 and "HTTP 404" in detail:
            sync_error = (
                "Digio could not find this signing request during the status check. "
                f"{detail}"
            )
            db.documents.update_one(
                {"_id": doc["_id"]},
                {
                    "$set": {"digio.status": "not_found", "digio.syncError": sync_error},
                    "$unset": {"digio.pdfSyncError": ""},
                },
            )
            return {
                "status": "not_found",
                "documentId": document_id,
                "signedDocumentId": None,
                "signedDocumentName": None,
                "syncError": sync_error,
                "pdfSyncError": None,
            }
        raise
    status = str(result.get("agreement_status") or result.get("status") or "requested").strip()
    db.documents.update_one(
        {"_id": doc["_id"]},
        {"$set": {"digio.status": status}, "$unset": {"digio.syncError": ""}},
    )
    signed_document = None
    pdf_sync_error = None
    if status.casefold() in ("completed", "signed"):
        signed_document = db.documents.find_one({"leadId": lead["_id"], "sourceDigioId": document_id})
        if not signed_document:
            response = None
            for attempt in range(2):
                try:
                    response = _digio_request(
                        "GET", f"/v2/client/document/download/{document_id}",
                        operation="download of the signed PDF",
                    )
                except HTTPException as error:
                    detail = str(error.detail)
                    if error.status_code == 502 and "HTTP 404" in detail:
                        pdf_sync_error = f"Digio has not made the signed PDF available yet. Sync will retry. {detail}"
                        response = None
                        break
                    raise
                if response.content.lstrip(b"\xef\xbb\xbf \r\n\t").startswith(b"%PDF"):
                    break
                if attempt == 0:
                    time.sleep(0.5)
                else:
                    pdf_sync_error = "Digio has not returned a valid signed PDF yet. Sync will retry shortly."
            if response is not None and not pdf_sync_error:
                filename = f"signed-{kind}-{document_id}.pdf"
                grid_id = gridfs.GridFS(db).put(response.content, filename=filename, content_type="application/pdf")
                signed_document_id = db.documents.insert_one({
                    "leadId": lead["_id"], "name": f"Signed {CATEGORIES[kind]}",
                    "category": CATEGORIES[kind], "originalFileName": filename,
                    "gridFsId": grid_id, "sourceDigioId": document_id,
                    "uploadedAt": datetime.now(timezone.utc), "uploadedBy": ObjectId(current_user["_id"]),
                }).inserted_id
                signed_document = {"_id": signed_document_id, "originalFileName": filename}

    if signed_document:
        db.documents.update_one({"_id": doc["_id"]}, {"$unset": {"digio.pdfSyncError": ""}})
    elif pdf_sync_error:
        db.documents.update_one({"_id": doc["_id"]}, {"$set": {"digio.pdfSyncError": pdf_sync_error}})
    elif status.casefold() not in ("completed", "signed"):
        db.documents.update_one({"_id": doc["_id"]}, {"$unset": {"digio.pdfSyncError": ""}})
    return {
        "status": status,
        "documentId": document_id,
        "signedDocumentId": str(signed_document["_id"]) if signed_document else None,
        "signedDocumentName": signed_document.get("originalFileName") if signed_document else None,
        "pdfSyncError": pdf_sync_error,
    }
