from io import BytesIO

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pypdf import PdfReader

from middleware.auth import get_current_user


router = APIRouter(prefix="/api/eoi", tags=["eoi"])
MAX_PDF_SIZE = 20 * 1024 * 1024
MAX_PDF_PAGES = 100


@router.post("/extract")
async def extract_eoi_pdf(file: UploadFile = File(...), current_user=Depends(get_current_user)):
    """Extract selectable text from an EOI PDF for the authenticated review form."""
    filename = (file.filename or "").lower()
    if not filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a PDF file.")

    contents = await file.read(MAX_PDF_SIZE + 1)
    if len(contents) > MAX_PDF_SIZE:
        raise HTTPException(status_code=413, detail="PDF is too large. Maximum size is 20 MB.")
    if b"%PDF-" not in contents[:1024]:
        raise HTTPException(status_code=400, detail="This file does not appear to be a valid PDF.")

    try:
        reader = PdfReader(BytesIO(contents), strict=False)
        if reader.is_encrypted:
            raise HTTPException(status_code=400, detail="This PDF is password protected. Please upload an unlocked copy.")
        if len(reader.pages) > MAX_PDF_PAGES:
            raise HTTPException(status_code=400, detail="This PDF has more than 100 pages. Please upload the EOI document by itself.")
        pages = [
            {"page": index + 1, "text": (page.extract_text() or "").strip()}
            for index, page in enumerate(reader.pages)
        ]
        pdf_fields = []
        for name, field in (reader.get_fields() or {}).items():
            value = field.get("/V")
            if value is not None and str(value).strip() and str(value).strip() not in {"/Off", "/None"}:
                pdf_fields.append({"label": str(name), "value": str(value).strip()})
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Could not read this PDF. Please try another copy.") from exc

    extracted_text = "\n".join(page["text"] for page in pages).strip()
    if not extracted_text and not pdf_fields:
        return {
            "fileName": file.filename,
            "pageCount": len(pages),
            "pages": pages,
            "formFields": [],
            "pagesWithoutText": [page["page"] for page in pages],
            "requiresOcr": True,
        }

    return {
        "fileName": file.filename,
        "pageCount": len(pages),
        "pages": pages,
        "formFields": pdf_fields,
        "pagesWithoutText": [page["page"] for page in pages if not page["text"]],
        "requiresOcr": False,
    }
