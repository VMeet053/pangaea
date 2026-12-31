"""Convert PDF form values to the text fields supported by the EOI review form."""


def is_signature_payload(value):
    return isinstance(value, str) and "/Sig" in value and ("/Contents" in value or "/SubFilter" in value)


def extract_form_fields(pdf_fields):
    result = []
    for name, field in (pdf_fields or {}).items():
        if not isinstance(field, dict) or str(field.get("/FT") or "") == "/Sig":
            continue
        value = field.get("/V")
        if isinstance(value, (list, tuple)):
            value = ", ".join(str(part) for part in value if isinstance(part, (str, int, float)))
        elif not isinstance(value, (str, int, float)):
            continue
        value = str(value).strip()
        label = str(name).strip()
        if not label or len(label) > 200 or not value or len(value) > 20_000 or value in {"/Off", "/None"} or is_signature_payload(value):
            continue
        result.append({"label": label, "value": value})
    return result
