from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from bson import ObjectId
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from uuid import uuid4
from pydantic import BaseModel, Field
from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query
from models.schemas import InvoiceCreate, InvoiceUpdate, PaymentCreate
from utils.pdf_gen import generate_invoice_pdf
from utils.trash import archive_record
from utils.financial_year import apply_financial_year
from utils.service_scope import service_scoped_query, validate_service_index

router = APIRouter(prefix="/api/finance", tags=["finance"])


class ScheduledPayment(BaseModel):
    dueDate: date
    amount: float = Field(gt=0, allow_inf_nan=False)


class PaymentScheduleUpdate(BaseModel):
    installments: list[ScheduledPayment] = Field(max_length=100)


class RefundCreate(BaseModel):
    amount: float = Field(gt=0, allow_inf_nan=False)
    date: date
    reason: str = Field(min_length=1, max_length=1000)
    reference: str = Field(default="", max_length=200)


def _money(value):
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or amount != amount.quantize(Decimal("0.01")):
            raise InvalidOperation
        return amount
    except (InvalidOperation, ValueError):
        raise HTTPException(status_code=400, detail="Amounts must have at most two decimal places")


def _scoped_invoice(invoice_id, current_user):
    if not ObjectId.is_valid(invoice_id):
        raise HTTPException(status_code=404, detail="Invoice not found")
    invoice = db.invoices.find_one({"_id": ObjectId(invoice_id)})
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    _scoped_lead(invoice.get("leadId"), current_user)
    return invoice


@router.put("/invoices/{invoice_id}/payment-schedule")
def update_payment_schedule(invoice_id: str, schedule: PaymentScheduleUpdate, current_user=Depends(get_current_user)):
    invoice = _scoped_invoice(invoice_id, current_user)
    if invoice.get("status") == "VOID":
        raise HTTPException(status_code=400, detail="A void invoice cannot be scheduled")
    installments = sorted(schedule.installments, key=lambda item: item.dueDate)
    total = sum((_money(item.amount) for item in installments), Decimal("0"))
    invoice_total = Decimal(str(invoice.get("totalAmount") or 0)).quantize(Decimal("0.01"))
    if installments and total != invoice_total:
        raise HTTPException(status_code=400, detail="Installments must add up to the invoice total")
    rows = [{"dueDate": item.dueDate.isoformat(), "amount": item.amount} for item in installments]
    db.invoices.update_one({"_id": invoice["_id"]}, {"$set": {
        "paymentSchedule": rows, "updatedAt": datetime.now(timezone.utc),
    }})
    return {"paymentSchedule": rows}


@router.post("/invoices/{invoice_id}/refunds")
def record_refund(invoice_id: str, refund: RefundCreate, current_user=Depends(get_current_user)):
    invoice = _scoped_invoice(invoice_id, current_user)
    amount = _money(refund.amount)
    paid = Decimal(str(invoice.get("paidAmount") or 0)).quantize(Decimal("0.01"))
    if invoice.get("status") == "VOID" or amount > paid:
        raise HTTPException(status_code=400, detail="Refund cannot exceed the amount paid on an active invoice")
    if not refund.reason.strip():
        raise HTTPException(status_code=400, detail="A refund reason is required")
    remaining = paid - amount
    total = Decimal(str(invoice.get("totalAmount") or 0)).quantize(Decimal("0.01"))
    status = "PAID" if remaining >= total else "PARTIAL" if remaining > 0 else "DRAFT"
    entry = {"id": str(uuid4()), "amount": float(amount), "date": refund.date.isoformat(),
             "reason": refund.reason.strip(), "reference": refund.reference.strip(),
             "recordedAt": datetime.now(timezone.utc), "recordedById": str(current_user["_id"]),
             "recordedByName": current_user.get("name") or current_user.get("email") or ""}
    result = db.invoices.update_one({"_id": invoice["_id"], "paidAmount": invoice.get("paidAmount", 0), "status": {"$ne": "VOID"}}, {
        "$set": {"paidAmount": float(remaining), "status": status, "updatedAt": datetime.now(timezone.utc)},
        "$push": {"refunds": entry},
    })
    if not result.matched_count:
        raise HTTPException(status_code=409, detail="Invoice balance changed. Refresh and try again")
    return {"refund": entry}

def generate_invoice_number():
    year = datetime.now().year
    count = db.invoices.count_documents({}) + 1
    return f"INV-{year}-{count:05d}"

def _invoice_lines(invoice_id):
    """Return only JSON-safe invoice line fields, in their display order."""
    rows = db.invoiceLines.find({"invoiceId": ObjectId(invoice_id)}).sort("sortOrder", 1)
    return [{
        "description": row.get("description", ""),
        "quantity": row.get("quantity", 1),
        "unitExGst": row.get("unitExGst", 0),
        "gstRatePct": row.get("gstRatePct", 0),
        "grossAmount": row.get("grossAmount", 0),
    } for row in rows]

def _serialise_invoice(inv):
    inv["_id"] = str(inv["_id"])
    inv["leadId"] = str(inv["leadId"])
    inv["lines"] = _invoice_lines(inv["_id"])
    inv["description"] = " + ".join(line["description"] for line in inv["lines"] if line["description"]) or "No description"
    return inv

def _issuer_country_for_lead(lead):
    """Use the owning branch country; fall back to the lead address for legacy records."""
    branch_id = lead.get("branchId") if lead else None
    if branch_id:
        try:
            branch = db.branches.find_one({"_id": ObjectId(str(branch_id))})
            if branch and branch.get("country"):
                return branch["country"]
        except Exception:
            pass
    return (lead or {}).get("country") or "India"

def _country_key(country):
    value = str(country or "").strip().casefold()
    return {"au": "australia", "aus": "australia", "in": "india"}.get(value, value)


def _scoped_lead(lead_id, current_user):
    try:
        lead_oid = ObjectId(str(lead_id))
    except Exception:
        raise HTTPException(status_code=404, detail="Lead not found")
    lead = db.leads.find_one({"_id": lead_oid, **get_lead_scope_query(current_user)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    return lead

@router.post("/invoices")
def create_invoice(invoice: InvoiceCreate, current_user = Depends(get_current_user)):
    inv_number = generate_invoice_number()
    lead = _scoped_lead(invoice.leadId, current_user)
    service_index = validate_service_index(lead, invoice.serviceIndex)
    issuer_country = _issuer_country_for_lead(lead)
    international = issuer_country.strip().lower() != "india"
    
    total_gross = 0
    lines = []
    
    for line in invoice.lines:
        net = line.quantity * line.unitExGst
        gst_rate = line.gstRatePct
        gst = net * (gst_rate / 100)
        gross = net + gst
        total_gross += gross
        
        lines.append({
            "description": line.description,
            "quantity": line.quantity,
            "unitExGst": line.unitExGst,
            "gstRatePct": gst_rate,
            "grossAmount": gross
        })
        
    inv_dict = {
        "leadId": ObjectId(invoice.leadId),
        "number": inv_number,
        "status": "DRAFT",
        "currency": invoice.currency,
        "issuerCountry": issuer_country,
        "notes": invoice.notes,
        "dueDate": invoice.dueDate,
        "createdAt": datetime.now(timezone.utc),
        "updatedAt": datetime.now(timezone.utc),
        "createdById": str(current_user["_id"]),
        "totalAmount": total_gross,
        "paidAmount": 0
    }
    if service_index is not None:
        inv_dict["serviceIndex"] = service_index
    
    result = db.invoices.insert_one(inv_dict)
    
    for idx, line in enumerate(lines):
        line["invoiceId"] = result.inserted_id
        line["sortOrder"] = idx
        db.invoiceLines.insert_one(line)
        
    return {"id": str(result.inserted_id), "number": inv_number}

@router.put("/invoices/{invoice_id}")
def update_invoice(invoice_id: str, update: InvoiceUpdate, current_user = Depends(get_current_user)):
    try:
        invoice = db.invoices.find_one({"_id": ObjectId(invoice_id)})
    except Exception:
        invoice = None
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    lead = _scoped_lead(invoice.get("leadId"), current_user)
    if update.serviceIndex is not None:
        validate_service_index(lead, update.serviceIndex)
        scoped_invoice = service_scoped_query({"_id": invoice["_id"]}, lead, update.serviceIndex)
        if not db.invoices.find_one(scoped_invoice, {"_id": 1}):
            raise HTTPException(status_code=404, detail="Invoice not found for the selected service")
    if invoice.get("status") == "PAID":
        raise HTTPException(status_code=400, detail="A paid invoice cannot be edited")

    changes = update.model_dump(exclude_unset=True, exclude={"lines", "serviceIndex"})
    changes["updatedAt"] = datetime.now(timezone.utc)
    if update.lines is not None:
        replacement_lines = []
        total_gross = 0
        issuer_country = invoice.get("issuerCountry") or _issuer_country_for_lead(db.leads.find_one({"_id": invoice["leadId"]}))
        international = issuer_country.strip().lower() != "india"
        for item in update.lines:
            net = item.quantity * item.unitExGst
            gst_rate = item.gstRatePct
            gross = net + net * (gst_rate / 100)
            total_gross += gross
            replacement_lines.append({
                "description": item.description, "quantity": item.quantity,
                "unitExGst": item.unitExGst, "gstRatePct": gst_rate,
                "grossAmount": gross,
            })
        if total_gross < invoice.get("paidAmount", 0):
            raise HTTPException(status_code=400, detail="Invoice total cannot be below the recorded payment")
        if invoice.get("paymentSchedule") and _money(round(total_gross, 2)) != _money(round(invoice.get("totalAmount") or 0, 2)):
            raise HTTPException(status_code=400, detail="Clear the payment schedule before changing the invoice total")
        db.invoiceLines.delete_many({"invoiceId": invoice["_id"]})
        for index, line in enumerate(replacement_lines):
            line.update({"invoiceId": invoice["_id"], "sortOrder": index})
            db.invoiceLines.insert_one(line)
        changes["totalAmount"] = total_gross
        changes["issuerCountry"] = issuer_country
        if invoice.get("paidAmount", 0) == 0:
            changes["status"] = "DRAFT"
    db.invoices.update_one({"_id": invoice["_id"]}, {"$set": changes})
    return {"message": "Invoice updated"}

@router.delete("/invoices/{invoice_id}")
def delete_invoice(invoice_id: str, current_user = Depends(get_current_user)):
    if current_user.get("role") != "CEO" and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Only the CEO can move invoices to Trash")
    try:
        invoice = db.invoices.find_one({"_id": ObjectId(invoice_id)})
    except Exception:
        invoice = None
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    try:
        _scoped_lead(invoice.get("leadId"), current_user)
    except HTTPException as error:
        # A CEO can clean up orphan invoices after the linked lead has been
        # permanently removed. Other users still need the lead scope check.
        if current_user.get("role") != "CEO" or error.status_code != 404:
            raise
    invoice_lines = list(db.invoiceLines.find({"invoiceId": invoice["_id"]}))
    payments = list(db.payments.find({"invoiceId": invoice["_id"]}))
    archive_record(
        "invoices", invoice, "Finance", "Invoice", current_user,
        invoice.get("number") or str(invoice["_id"]),
        related_data={"invoiceLines": invoice_lines, "payments": payments},
    )
    db.invoiceLines.delete_many({"invoiceId": invoice["_id"]})
    db.payments.delete_many({"invoiceId": invoice["_id"]})
    return {"message": "Invoice moved to Trash"}

@router.get("/invoices")
def get_all_invoices(current_user = Depends(get_current_user)):
    if current_user["role"] not in ["CEO", "DIRECTOR", "ADMIN", "FINANCE"] and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Not authorized")
    user_country = _country_key(current_user.get("country"))
    is_global = current_user["role"] == "CEO" or user_country in ("global", "all")
    expected_currency = {"australia": "AUD", "india": "INR"}.get(user_country)
    if not is_global and not user_country:
        return []
    invoice_query = {}
    if current_user.get("activeBranchId"):
        visible_lead_ids = [lead["_id"] for lead in db.leads.find(get_lead_scope_query(current_user), {"_id": 1})]
        if not visible_lead_ids:
            return []
        invoice_query["leadId"] = {"$in": visible_lead_ids}
    invoice_query = apply_financial_year(invoice_query, current_user, "createdAt")
    cursor = db.invoices.find(invoice_query).sort("createdAt", -1)
    invs = []
    leads_by_id = {}
    for inv in cursor:
        lead_id = inv.get("leadId")
        if lead_id not in leads_by_id:
            leads_by_id[lead_id] = db.leads.find_one({"_id": lead_id}, {"fullName": 1, "firstName": 1, "lastName": 1, "branchId": 1, "country": 1}) or {}
        lead = leads_by_id[lead_id]
        issuer_country = inv.get("issuerCountry")
        if not issuer_country:
            issuer_country = _issuer_country_for_lead(lead)
        if not is_global:
            if _country_key(issuer_country) != user_country:
                continue
            if expected_currency and str(inv.get("currency", "")).strip().upper() != expected_currency:
                continue
        inv["issuerCountry"] = issuer_country
        inv["clientName"] = lead.get("fullName") or " ".join(filter(None, (lead.get("firstName"), lead.get("lastName")))) or "Unknown client"
        invs.append(_serialise_invoice(inv))
    return invs

@router.get("/invoices/lead/{lead_id}")
def get_lead_invoices(lead_id: str, service_index: int | None = Query(None, alias="serviceIndex"), current_user = Depends(get_current_user)):
    lead = _scoped_lead(lead_id, current_user)
    invoice_base_query = service_scoped_query({"leadId": ObjectId(lead_id)}, lead, service_index)
    invoice_query = apply_financial_year(invoice_base_query, current_user, "createdAt")
    cursor = db.invoices.find(invoice_query).sort("createdAt", -1)
    invs = []
    for inv in cursor:
        invs.append(_serialise_invoice(inv))
    return invs

@router.post("/invoices/{invoice_id}/payments")
def add_payment(invoice_id: str, payment: PaymentCreate, current_user = Depends(get_current_user)):
    invoice = db.invoices.find_one({"_id": ObjectId(invoice_id)})
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    _scoped_lead(invoice.get("leadId"), current_user)
        
    if invoice["status"] == "VOID":
        raise HTTPException(status_code=400, detail="Cannot pay void invoice")
        
    pay_dict = {
        "invoiceId": ObjectId(invoice_id),
        "amount": payment.amount,
        "method": payment.method,
        "reference": payment.reference,
        "paidAt": datetime.now(timezone.utc),
        "recordedById": str(current_user["_id"])
    }
    
    db.payments.insert_one(pay_dict)
    
    new_paid = invoice.get("paidAmount", 0) + payment.amount
    status = "PARTIAL"
    if new_paid >= invoice["totalAmount"]:
        status = "PAID"
        
    db.invoices.update_one({"_id": ObjectId(invoice_id)}, {
        "$set": {
            "paidAmount": new_paid,
            "status": status,
            "updatedAt": datetime.now(timezone.utc)
        }
    })
    
    return {"message": "Payment recorded"}

@router.get("/invoices/{invoice_id}/pdf")
def download_invoice_pdf(invoice_id: str, inline: bool = False, current_user = Depends(get_current_user)):
    invoice = db.invoices.find_one({"_id": ObjectId(invoice_id)})
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
        
    lead = _scoped_lead(invoice.get("leadId"), current_user)
    invoice["issuerCountry"] = invoice.get("issuerCountry") or _issuer_country_for_lead(lead)
    lines = list(db.invoiceLines.find({"invoiceId": ObjectId(invoice_id)}).sort("sortOrder", 1))
    
    pdf_buffer = generate_invoice_pdf(invoice, lead, lines)
    
    return StreamingResponse(
        pdf_buffer, 
        media_type="application/pdf", 
        headers={"Content-Disposition": ('inline' if inline else 'attachment') + f"; filename={invoice['number']}.pdf"}
    )
