import io
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from reportlab.pdfgen import canvas
from reportlab.pdfbase.pdfmetrics import stringWidth

ASSETS = Path(__file__).resolve().parents[1] / "assets"
TEMPLATES = {
    "client": ASSETS / "client-service-agreement.pdf",
    "payment": ASSETS / "payment-agreement.pdf",
}


def _clean(value):
    return str(value or "").replace("\n", " ").strip()[:100]


def _date(value):
    value = _clean(value)
    parts = value.split("-")
    return "/".join(reversed(parts)) if len(parts) == 3 else value


def payment_currency_country(value):
    currency = " ".join(_clean(value).upper().split())
    return {
        "INR": "INDIA", "IND": "INDIA", "INDIA": "INDIA", "INDIAN RUPEE": "INDIA",
        "AUD": "AUSTRALIA", "AUSTRALIAN DOLLAR": "AUSTRALIA",
        "CAD": "CANADA", "CANADIAN DOLLAR": "CANADA",
        "USD": "UNITED STATES", "US DOLLAR": "UNITED STATES",
        "GBP": "UNITED KINGDOM", "BRITISH POUND": "UNITED KINGDOM",
        "NZD": "NEW ZEALAND", "AED": "UNITED ARAB EMIRATES",
        "SGD": "SINGAPORE", "JPY": "JAPAN", "CHF": "SWITZERLAND",
    }.get(currency, "")


def signature_coordinates(kind, pdf_bytes, client_identifier, sender_identifier):
    reader = PdfReader(io.BytesIO(pdf_bytes))
    if not reader.pages or kind not in TEMPLATES:
        raise ValueError("Invalid agreement PDF")
    page_number = str(len(reader.pages))
    page = reader.pages[-1]
    width, height = float(page.mediabox.width), float(page.mediabox.height)
    if kind == "client" and len(reader.pages) == 3:
        boxes = [(61, 389, 278, 424), (318, 389, 534, 424)]
    elif kind == "payment" and len(reader.pages) == 1:
        boxes = [(47, 78, 287, 105), (309, 78, 548, 105)]
    elif kind == "client":
        boxes = [(65, 517, 275, 536), (318, 517, 533, 536)]
    else:
        boxes = [(65, 562, 245, 583), (297, 562, 480, 583)]
    coordinates = {}
    for identifier, (llx, lly, urx, ury) in zip((client_identifier, sender_identifier), boxes):
        if not (0 <= llx < urx <= width and 0 <= lly < ury <= height):
            raise ValueError("Signature box falls outside the agreement page")
        coordinates[identifier] = {page_number: [dict(llx=llx, lly=lly, urx=urx, ury=ury)]}
    return coordinates


def generate_agreement(kind, data):
    if kind not in TEMPLATES:
        raise ValueError("Unknown agreement")
    reader = PdfReader(str(TEMPLATES[kind]))
    writer = PdfWriter()
    writer.clone_document_from_reader(reader)
    name = _clean(data.get("fullName") or (str(data.get("firstName", "")) + " " + str(data.get("lastName", ""))).strip())
    phone = _clean(data.get("phone") or next((str(p.get("contactCode", "")) + " " + str(p.get("contactNumber", "")) for p in data.get("phoneNumbers", []) if p.get("isPreferred")), ""))
    email = _clean(data.get("email") or next((e.get("emailAddress", "") for e in data.get("emailAddresses", []) if e.get("isPreferred")), ""))
    address = _clean(data.get("address") or next((", ".join(str(a.get(k, "")) for k in ("addressLine1", "addressLine2", "city", "state", "country", "zipcode") if a.get(k)) for a in data.get("addresses", []) if a.get("isDefault")), ""))
    common = [name, _clean(data.get("passportNumber")), phone, email]
    if kind == "client":
        rows = [(209, name), (235, _clean(data.get("passportNumber"))), (261, _date(data.get("dateOfBirth"))), (287, address), (313, phone), (339, email)]
        placements = {0: [(245, y, value, 235) for y, value in rows],
                      2: [(158, 560, _clean(data.get("leadCode")), 130), (395, 560, _clean(data.get("serviceType") or data.get("productLine")), 140)]}
    else:
        jurisdiction_country = payment_currency_country(data.get("paymentCurrency"))
        placements = {0: [
            (47, 181, common[0], 240), (309, 181, common[1], 239),
            (47, 212, common[2], 240), (309, 212, common[3], 239),
            (47, 274, _clean(data.get("serviceType") or data.get("productLine")), 240),
            (309, 274, _clean(data.get("paymentCurrency")), 239),
            (309, 324, _clean(data.get("tokenAmount")), 100),
            (430, 324, _date(data.get("tokenDueDate")), 115),
            (309, 350, _clean(data.get("visaGrantAmount")), 100),
            (430, 350, _date(data.get("visaGrantDueDate")), 115),
            (309, 376, _clean(data.get("remainingAmount")), 100),
            (430, 376, _date(data.get("remainingDueDate")), 115),
            (178, 517, jurisdiction_country, 165)]}
    for index, page in enumerate(writer.pages):
        if not placements.get(index):
            continue
        packet = io.BytesIO()
        layer = canvas.Canvas(packet, pagesize=(float(page.mediabox.width), float(page.mediabox.height)))
        for x, top, value, max_width in placements.get(index, []):
            # Fit the complete value and keep descenders clear of the printed rule.
            width = stringWidth(value, "Helvetica", 9)
            font_size = min(9, 9 * max_width / width) if width else 9
            layer.setFont("Helvetica", font_size)
            # Keep the text baseline above each template's printed rule.
            baseline_offset = -3 if kind == "client" else (-4 if top < 300 else -2)
            layer.drawString(x, float(page.mediabox.height) - top - baseline_offset, value)
        layer.save()
        packet.seek(0)
        page.merge_page(PdfReader(packet).pages[0])
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()
