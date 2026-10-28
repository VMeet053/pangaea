"""Client-facing lead details and attachment preparation."""
import base64
import re
from html import escape
from pathlib import PurePosixPath

from fastapi import HTTPException
from pydantic import TypeAdapter, EmailStr, ValidationError
from models.schemas import LeadCreate

# CRM ownership and internal commentary are not client profile information.
INTERNAL_FIELDS = {"branchId", "ownerId", "referringPartnerId", "notes", "tags"}

# Display order is independent of the database/schema field order.
EMAIL_SECTIONS = [
    ("Application Overview", "leadCode leadStatus source productLine services"),
    ("Personal Information", "fullName firstName lastName gender dateOfBirth maritalStatus placeOfBirth"),
    ("Contact Information", "email emailType emailAddresses phone contactCode contactType phoneNumbers consentContact"),
    ("Address Information", "addressType addressLine1 addressLine2 city state country zipcode addresses"),
    ("Passport Information", "passportNumber countryOfPassport passportIssueDate passportExpiryDate passportIssuePlace"),
    ("Visa & Travel Information", "preferredVisa currentVisaType visaExpiryDate targetCountryPrimary targetCountrySecondary travelledCountries visaRejected visaRejectedCountries"),
    ("Employer Information", "isEmployer companyName companyRegNumber companyRegDate companyStatus companyEmail companyPhone companyWebsite companyAddress primaryContactName primaryContactEmail primaryContactPhone employerSecondaryContactName employerSecondaryContactEmail employerSecondaryContactPhone"),
    ("Secondary Applicants", "secondaryRelationship secondaryFirstName secondaryLastName secondaryDob secondaryPassport secondaryContactCode secondaryContactNumber secondaryEmail secondaryAddress secondaryApplicants"),
    ("Payment Information", "tokenAmount tokenDueDate visaGrantAmount visaGrantDueDate"),
    ("Social Profiles", "facebookLink twitterLink instagramLink youtubeLink linkedinLink"),
]


def detail_sections(lead):
    available = {k: lead[k] for k in ["leadCode", *LeadCreate.model_fields]
                 if k not in INTERNAL_FIELDS and lead.get(k) not in (None, "", [])}
    sections = []
    for heading, fields in EMAIL_SECTIONS:
        rows = [(label(k), display(available.pop(k))) for k in fields.split() if k in available]
        if rows:
            sections.append((heading, rows))
    if available:
        sections.append(("Additional Information", [(label(k), display(v)) for k, v in available.items()]))
    return sections


def section_table(heading, rows):
    cells = []
    for index, (key, value) in enumerate(rows):
        background = "#ffffff" if index % 2 else "#f8fafc"
        cells.append(
            f'<tr style="background-color:{background}">'
            '<th scope="row" width="35%" style="text-align:left;vertical-align:top;padding:10px 12px;'
            'border:1px solid #dbe3ec;font-size:13px;font-weight:bold;color:#334155">'
            f'{escape(key)}</th>'
            '<td style="vertical-align:top;padding:10px 12px;border:1px solid #dbe3ec;'
            'font-size:13px;color:#0f172a;word-break:break-word;overflow-wrap:anywhere">'
            f'{escape(value).replace(chr(10), "<br>")}</td></tr>'
        )
    return (
        '<table width="100%" cellpadding="0" cellspacing="0" '
        'style="width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:20px;line-height:1.5">'
        '<thead><tr><th colspan="2" style="text-align:left;background-color:#eaf3fa;color:#075985;'
        'padding:12px;border:1px solid #dbe3ec;font-size:15px;font-weight:bold">'
        f'{escape(heading)}</th></tr></thead><tbody>{"".join(cells)}</tbody></table>'
    )


def registered_email(lead):
    addresses = lead.get("emailAddresses") or []
    preferred = next((a.get("emailAddress") for a in addresses if a.get("isPreferred")), None)
    recipient = preferred or lead.get("email") or next((a.get("emailAddress") for a in addresses if a.get("emailAddress")), "")
    try:
        return str(TypeAdapter(EmailStr).validate_python(recipient.strip()))
    except (ValidationError, AttributeError):
        raise HTTPException(status_code=400, detail="Add a valid registered client email before sending.")


def label(key):
    return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", key).replace("_", " ").title()


def display(value):
    if isinstance(value, dict):
        return "; ".join(f"{label(k)}: {display(v)}" for k, v in value.items()
                         if k not in {"_id", "assignTo"} and v not in (None, "", []))
    if isinstance(value, list):
        return "\n".join(display(item) for item in value)
    if isinstance(value, bool):
        return "Yes" if value else "No"
    return str(value)


def prepare_email(lead, documents, read_document):
    recipient = registered_email(lead)
    sections = detail_sections(lead)
    attachments = []
    total = 0
    used_names = set()
    for doc in documents:
        name = PurePosixPath((doc.get("originalFileName") or "document").replace("\\", "/")).name
        name = re.sub(r"[\r\n\x00]", "", name) or "document"
        original = name
        index = 2
        while name.casefold() in used_names:
            path = PurePosixPath(original)
            name = f"{path.stem}-{index}{path.suffix}"
            index += 1
        used_names.add(name.casefold())
        try:
            content = read_document(doc)
        except (HTTPException, OSError, KeyError):
            raise HTTPException(status_code=409, detail=f"Cannot send: {name} is missing. Upload it again first.")
        total += len(content)
        # Leave room for base64/MIME overhead and the email body.
        if total > 25 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Documents exceed the 25 MB email attachment limit. No email was sent.")
        attachments.append({"filename": name, "content": base64.b64encode(content).decode("ascii")})
    text = "Dear " + (lead.get("fullName") or "Client") + ",\n\nYour registered details:\n\n"
    text += "\n\n".join(heading + "\n" + "\n".join(f"{key}: {value}" for key, value in rows)
                          for heading, rows in sections)
    text += "\n\nDocuments attached:\n" + ("\n".join(a["filename"] for a in attachments) or "No uploaded documents.")
    text += "\n\nRegards,\nPangaea Pathways"
    document_rows = [(f"Document {i}", a["filename"]) for i, a in enumerate(attachments, 1)]
    html = (
        '<!doctype html><html><body style="margin:0;padding:16px;background-color:#f1f5f9;'
        'font-family:Arial,Helvetica,sans-serif;color:#0f172a">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        'style="max-width:720px;background-color:#ffffff"><tr><td style="padding:24px">'
        '<h1 style="margin:0 0 8px;font-size:22px;font-weight:bold;color:#075985">Pangaea Pathways</h1>'
        '<p style="margin:0 0 24px;color:#64748b;font-size:14px">Your Details &amp; Documents</p>'
        f'<p style="font-size:14px">Dear {escape(lead.get("fullName") or "Client")},</p>'
        '<p style="font-size:14px;line-height:1.6">Please review your registered details below. '
        'Your uploaded documents are included as attachments.</p>'
        + "".join(section_table(heading, rows) for heading, rows in sections)
        + section_table("Attached Documents", document_rows or [("Documents", "No uploaded documents.")])
        + '<p style="font-size:14px;line-height:1.6">Regards,<br><strong>Pangaea Pathways</strong></p>'
        '</td></tr></table></td></tr></table></body></html>'
    )
    return recipient, html, text, attachments
