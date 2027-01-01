from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from bson import ObjectId
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from uuid import uuid4
from pydantic import BaseModel, EmailStr, Field
from base64 import b64encode
from html import escape
from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query
from models.schemas import InvoiceCreate, InvoiceUpdate, ManualInvoiceCreate, PaymentCreate
from utils.pdf_gen import generate_invoice_pdf
from utils.trash import archive_record
from utils.financial_year import apply_financial_year
from utils.service_scope import service_scoped_query, validate_service_index
from utils.permissions import user_has_permission
from utils.email_utils import send_reminder_email
from utils.lead_email import registered_email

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


class InvoiceEmailRequest(BaseModel):
    email: EmailStr | None = None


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
    if invoice.get("leadId"):
        _scoped_lead(invoice.get("leadId"), current_user)
    elif invoice.get("manualInvoice"):
        _scoped_manual_invoice(invoice, current_user)
    else:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return invoice


def _scoped_manual_invoice(invoice, current_user):
    role = current_user.get("role")
    if role in ("CEO", "MASTER_ADMIN"):
        return invoice

    invoice_country = _country_key(invoice.get("issuerCountry") or invoice.get("country"))
    active_branch_id = current_user.get("activeBranchId")
    invoice_branch_ids = {str(value) for value in (invoice.get("branchIds") or []) if value}
    if invoice.get("branchId"):
        invoice_branch_ids.add(str(invoice["branchId"]))
    if active_branch_id:
        active_branch = db.branches.find_one({"_id": ObjectId(str(active_branch_id))}, {"country": 1}) if ObjectId.is_valid(str(active_branch_id)) else None
        if not active_branch or _country_key(active_branch.get("country")) != invoice_country:
            raise HTTPException(status_code=404, detail="Invoice not found")
        if invoice_branch_ids and str(active_branch_id) not in invoice_branch_ids:
            raise HTTPException(status_code=404, detail="Invoice not found")
        return invoice

    assigned_branch_ids = current_user.get("branchIds") or []
    if current_user.get("branchId"):
        assigned_branch_ids = [*assigned_branch_ids, current_user["branchId"]]
    assigned_branch_ids = {str(value) for value in assigned_branch_ids if value}
    if assigned_branch_ids and invoice_branch_ids:
        if not assigned_branch_ids.intersection(invoice_branch_ids):
            raise HTTPException(status_code=404, detail="Invoice not found")
        return invoice

    if not invoice_country or invoice_country != _country_key(current_user.get("country")):
        raise HTTPException(status_code=404, detail="Invoice not found")
    return invoice


@router.put("/invoices/{invoice_id}/payment-schedule")
def update_payment_schedule(invoice_id: str, schedule: PaymentScheduleUpdate, current_user=Depends(get_current_user)):
    invoice = _scoped_invoice(invoice_id, current_user)
    if invoice.get("status") == "VOID":
        raise HTTPException(status_code=400, detail="A void invoice cannot be scheduled")
    installments = sorted(schedule.installments, key=lambda item: item.dueDate)
    total = sum((_money(item.amount) for item in installments), Decimal("0"))
    refunded_total = sum((Decimal(str(item.get("amount") or 0)) for item in invoice.get("refunds") or [] if isinstance(item, dict)), Decimal("0"))
    invoice_total = max(Decimal("0"), Decimal(str(invoice.get("totalAmount") or 0)).quantize(Decimal("0.01")) - refunded_total)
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
    prior_refunds = sum((Decimal(str(item.get("amount") or 0)) for item in invoice.get("refunds") or [] if isinstance(item, dict)), Decimal("0"))
    total = max(Decimal("0"), Decimal(str(invoice.get("totalAmount") or 0)).quantize(Decimal("0.01")) - prior_refunds - amount)
    status = "PAID" if total > 0 and remaining >= total else "PARTIAL" if remaining > 0 else "DRAFT"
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
    inv["leadId"] = str(inv["leadId"]) if inv.get("leadId") else None
    inv["lines"] = _invoice_lines(inv["_id"])
    inv["description"] = " + ".join(line["description"] for line in inv["lines"] if line["description"]) or "No description"
    return inv

def _invoice_client_email(invoice, lead=None):
    if invoice.get("leadId"):
        if lead is None:
            lead = db.leads.find_one({"_id": invoice["leadId"]}) or {}
        try:
            return registered_email(lead)
        except HTTPException:
            pass
    try:
        return registered_email({"email": invoice.get("deliveryEmail") or invoice.get("clientEmail") or ""})
    except HTTPException:
        return ""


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


def _admission_services_for_finance(lead):
    services = [service for service in (lead or {}).get("services", []) if isinstance(service, dict)]
    admission_services = [
        (index, service)
        for index, service in enumerate(services)
        if str(service.get("serviceType") or "").strip().casefold() == "admission" or service.get("admissionCourse")
    ]
    if admission_services:
        return admission_services

    is_legacy_admission = (
        str((lead or {}).get("serviceType") or "").strip().casefold() == "admission"
        or (lead or {}).get("admissionCourse")
        or isinstance((lead or {}).get("admissionDetails"), dict)
    )
    if is_legacy_admission and not (lead or {}).get("admissionDeletedAt"):
        service = (lead or {}).get("admissionDetails") if isinstance((lead or {}).get("admissionDetails"), dict) else lead
        if not service.get("admissionDeletedAt"):
            return [(-1, service)]
    return []


def _payment_in_selected_financial_year(payment, current_user):
    financial_year = str(current_user.get("financialYear") or "").strip()
    parts = financial_year.split("-")
    if len(parts) != 2 or not parts[0].isdigit() or not parts[1].isdigit():
        return True
    start_year = int(parts[0])
    if start_year < 2000 or start_year > 2100 or int(parts[1]) != (start_year + 1) % 100:
        return True
    payment_value = payment.get("paymentDate") or payment.get("createdAt")
    if isinstance(payment_value, datetime):
        payment_day = payment_value.date()
    else:
        try:
            payment_day = date.fromisoformat(str(payment_value or "")[:10])
        except ValueError:
            return False
    return date(start_year, 7, 1) <= payment_day < date(start_year + 1, 7, 1)


def _admission_payment_currency(lead, service):
    currency = str(service.get("paymentCurrency") or service.get("currency") or (lead or {}).get("paymentCurrency") or (lead or {}).get("currency") or "").strip().upper()
    if currency:
        return currency
    admission_country = service.get("admissionCountry") or (lead or {}).get("admissionCountry") or (lead or {}).get("targetCountryPrimary")
    if _country_key(admission_country) == "india":
        return "INR"
    return "AUD"


def _admission_payment_amount(payment):
    try:
        return max(0.0, float(payment.get("amount") or 0))
    except (TypeError, ValueError):
        return 0.0


def _admission_refund_total(payment):
    total = 0.0
    for refund in payment.get("refunds") or []:
        if isinstance(refund, dict):
            try:
                total += max(0.0, float(refund.get("amount") or 0))
            except (TypeError, ValueError):
                continue
    return total


def _admission_refund_decimal_total(payment):
    total = Decimal("0.00")
    for refund in payment.get("refunds") or []:
        if not isinstance(refund, dict):
            continue
        try:
            amount = Decimal(str(refund.get("amount") or 0)).quantize(Decimal("0.01"))
            if amount.is_finite() and amount > 0:
                total += amount
        except (InvalidOperation, ValueError):
            continue
    return total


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


@router.post("/manual-invoices")
def create_manual_invoice(invoice: ManualInvoiceCreate, current_user=Depends(get_current_user)):
    if current_user.get("role") != "CEO" and not user_has_permission(current_user, "finance", "entry"):
        raise HTTPException(status_code=403, detail="You do not have permission to create invoices.")

    country = invoice.country.strip()
    country_key = _country_key(country)
    currency = invoice.currency.strip().upper()
    expected_currency = {"australia": "AUD", "india": "INR"}.get(country_key)
    if expected_currency and currency != expected_currency:
        raise HTTPException(status_code=400, detail=f"Invoices for {country} must use {expected_currency}.")
    try:
        due_date = date.fromisoformat(invoice.dueDate).isoformat()
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Choose a valid due date.")

    branch_ids = []
    active_branch_id = current_user.get("activeBranchId")
    if active_branch_id:
        if not ObjectId.is_valid(str(active_branch_id)):
            raise HTTPException(status_code=403, detail="The selected branch is not valid.")
        active_branch = db.branches.find_one({"_id": ObjectId(str(active_branch_id)), "isDeleted": {"$ne": True}})
        if not active_branch or _country_key(active_branch.get("country")) != country_key:
            raise HTTPException(status_code=403, detail="Choose the country for the selected branch.")
        branch_ids = [ObjectId(str(active_branch_id))]
    elif current_user.get("role") != "CEO" and current_user.get("role") != "MASTER_ADMIN":
        assigned_branch_ids = current_user.get("branchIds") or []
        if current_user.get("branchId"):
            assigned_branch_ids = [*assigned_branch_ids, current_user["branchId"]]
        valid_branch_ids = [ObjectId(str(value)) for value in assigned_branch_ids if ObjectId.is_valid(str(value))]
        if valid_branch_ids:
            matching_branches = list(db.branches.find({
                "_id": {"$in": valid_branch_ids},
                "country": {"$regex": f"^{country}$", "$options": "i"},
                "isDeleted": {"$ne": True},
            }, {"_id": 1}))
            if not matching_branches:
                raise HTTPException(status_code=403, detail="You can only create invoices for your assigned branch countries.")
            branch_ids = [branch["_id"] for branch in matching_branches]
        elif _country_key(current_user.get("country")) != country_key:
            raise HTTPException(status_code=403, detail="You can only create invoices for your country.")

    prepared_lines = []
    total_gross = 0.0
    for line in invoice.lines:
        description = line.description.strip()
        if not description or line.quantity < 1:
            raise HTTPException(status_code=400, detail="Each invoice line needs a description and quantity above zero.")
        unit_amount = _money(line.unitExGst)
        gst_rate = _money(line.gstRatePct)
        if unit_amount < 0 or gst_rate < 0 or gst_rate > 100:
            raise HTTPException(status_code=400, detail="Invoice line amounts and GST rates must be valid.")
        net = float(unit_amount) * line.quantity
        gst = net * float(gst_rate) / 100
        gross = net + gst
        total_gross += gross
        prepared_lines.append({
            "description": description,
            "quantity": line.quantity,
            "unitExGst": float(unit_amount),
            "gstRatePct": float(gst_rate),
            "grossAmount": gross,
        })

    now = datetime.now(timezone.utc)
    invoice_doc = {
        "manualInvoice": True,
        "clientName": invoice.clientName.strip(),
        "clientEmail": (invoice.clientEmail or "").strip(),
        "clientPhone": (invoice.clientPhone or "").strip(),
        "country": country,
        "issuerCountry": country,
        "branchId": branch_ids[0] if branch_ids else None,
        "branchIds": branch_ids,
        "number": generate_invoice_number(),
        "status": "DRAFT",
        "currency": currency,
        "notes": (invoice.notes or "").strip(),
        "dueDate": due_date,
        "createdAt": now,
        "updatedAt": now,
        "createdById": str(current_user["_id"]),
        "createdByName": current_user.get("name") or current_user.get("email") or "",
        "totalAmount": total_gross,
        "paidAmount": 0,
    }
    result = db.invoices.insert_one(invoice_doc)
    for index, line in enumerate(prepared_lines):
        line.update({"invoiceId": result.inserted_id, "sortOrder": index})
        db.invoiceLines.insert_one(line)
    return {"id": str(result.inserted_id), "number": invoice_doc["number"]}

@router.put("/invoices/{invoice_id}")
def update_invoice(invoice_id: str, update: InvoiceUpdate, current_user = Depends(get_current_user)):
    try:
        invoice = db.invoices.find_one({"_id": ObjectId(invoice_id)})
    except Exception:
        invoice = None
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    lead = _scoped_lead(invoice.get("leadId"), current_user) if invoice.get("leadId") else _scoped_manual_invoice(invoice, current_user)
    if update.serviceIndex is not None:
        if not lead:
            raise HTTPException(status_code=400, detail="A manual invoice does not have a lead service.")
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
        issuer_country = invoice.get("issuerCountry") or (_issuer_country_for_lead(db.leads.find_one({"_id": invoice["leadId"]})) if invoice.get("leadId") else "India")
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
    if invoice.get("leadId"):
        try:
            _scoped_lead(invoice.get("leadId"), current_user)
        except HTTPException as error:
            # A CEO can clean up orphan invoices after the linked lead has been
            # permanently removed. Other users still need the lead scope check.
            if current_user.get("role") != "CEO" or error.status_code != 404:
                raise
    elif invoice.get("manualInvoice"):
        _scoped_manual_invoice(invoice, current_user)
    else:
        raise HTTPException(status_code=404, detail="Invoice not found")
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
    if not is_global and not user_country and not current_user.get("activeBranchId"):
        return []
    invoice_query = {}
    if current_user.get("activeBranchId"):
        visible_lead_ids = [lead["_id"] for lead in db.leads.find(get_lead_scope_query(current_user), {"_id": 1})]
        active_branch_id = str(current_user["activeBranchId"])
        branch_values = [active_branch_id]
        if ObjectId.is_valid(active_branch_id):
            branch_values.append(ObjectId(active_branch_id))
        invoice_query = {"$or": [
            {"leadId": {"$in": visible_lead_ids}},
            {"manualInvoice": True, "$or": [
                {"branchId": {"$in": branch_values}},
                {"branchIds": {"$in": branch_values}},
            ]},
        ]}
    invoice_query = apply_financial_year(invoice_query, current_user, "createdAt")
    cursor = db.invoices.find(invoice_query).sort("createdAt", -1)
    invs = []
    leads_by_id = {}
    for inv in cursor:
        lead_id = inv.get("leadId")
        lead = {}
        if lead_id:
            if lead_id not in leads_by_id:
                leads_by_id[lead_id] = db.leads.find_one({"_id": lead_id}, {"fullName": 1, "firstName": 1, "lastName": 1, "branchId": 1, "country": 1, "email": 1, "emailAddresses": 1}) or {}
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
        inv["clientName"] = inv.get("clientName") or lead.get("fullName") or " ".join(filter(None, (lead.get("firstName"), lead.get("lastName")))) or "Unknown client"
        inv["clientEmail"] = _invoice_client_email(inv, lead)
        invs.append(_serialise_invoice(inv))
    return invs


@router.get("/lead-payments")
def get_lead_payments(current_user=Depends(get_current_user)):
    if current_user["role"] not in ["CEO", "DIRECTOR", "ADMIN", "FINANCE"] and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Not authorized")
    user_country = _country_key(current_user.get("country"))
    is_global = current_user["role"] == "CEO" or user_country in ("global", "all")
    expected_currency = {"australia": "AUD", "india": "INR"}.get(user_country)
    if not is_global and not user_country:
        return []

    lead_query = get_lead_scope_query(current_user) if current_user.get("activeBranchId") else {}
    rows = []
    leads = db.leads.find(lead_query, {
        "fullName": 1, "firstName": 1, "lastName": 1, "country": 1, "branchId": 1,
        "services": 1, "serviceType": 1, "admissionCourse": 1, "admissionSubCourse": 1,
        "admissionCountry": 1, "admissionDetails": 1, "admissionPayments": 1,
        "admissionDeletedAt": 1, "paymentCurrency": 1, "currency": 1, "targetCountryPrimary": 1,
    })
    for lead in leads:
        client_name = lead.get("fullName") or " ".join(filter(None, (lead.get("firstName"), lead.get("lastName")))) or "Unknown client"
        issuer_country = _issuer_country_for_lead(lead)
        for service_index, service in _admission_services_for_finance(lead):
            currency = _admission_payment_currency(lead, service)
            payment_country = {"AUD": "Australia", "INR": "India"}.get(currency, issuer_country)
            if not is_global and (_country_key(payment_country) != user_country or (expected_currency and currency != expected_currency)):
                continue
            course_name = service.get("admissionSubCourse") or service.get("courseName") or service.get("admissionCourse") or service.get("productLine") or "Admission"
            for payment_index, payment in enumerate(service.get("admissionPayments") or []):
                if not isinstance(payment, dict) or not _payment_in_selected_financial_year(payment, current_user):
                    continue
                payment_id = str(payment.get("id") or payment.get("_id") or f"{lead['_id']}:{service_index}:{payment_index}")
                amount = _admission_payment_amount(payment)
                refunded_amount = _admission_refund_total(payment)
                rows.append({
                    "_id": payment_id,
                    "leadId": str(lead["_id"]),
                    "serviceIndex": service_index,
                    "clientName": client_name,
                    "courseName": str(course_name),
                    "feeGroup": str(payment.get("feeGroup") or "Admission"),
                    "paymentType": str(payment.get("paymentType") or "Payment"),
                    "paymentDate": str(payment.get("paymentDate") or ""),
                    "amount": amount,
                    "refundedAmount": min(amount, refunded_amount),
                    "netAmount": max(0.0, amount - refunded_amount),
                    "currency": currency,
                    "country": payment_country,
                    "method": str(payment.get("method") or ""),
                    "paidBy": str(payment.get("paidBy") or ""),
                    "notes": str(payment.get("notes") or ""),
                    "refunds": [refund for refund in payment.get("refunds") or [] if isinstance(refund, dict)],
                })
    return sorted(rows, key=lambda row: row["paymentDate"], reverse=True)


@router.post("/lead-payments/{lead_id}/{service_index}/{payment_id}/refunds")
def record_lead_payment_refund(
    lead_id: str,
    service_index: int,
    payment_id: str,
    refund: RefundCreate,
    current_user=Depends(get_current_user),
):
    lead = _scoped_lead(lead_id, current_user)
    services = list(lead.get("services") or [])
    if service_index == -1:
        if any(
            isinstance(service, dict)
            and (str(service.get("serviceType") or "").strip().casefold() == "admission" or service.get("admissionCourse"))
            for service in services
        ) or lead.get("admissionDeletedAt"):
            raise HTTPException(status_code=404, detail="Admission payment not found")
        service = dict(lead.get("admissionDetails")) if isinstance(lead.get("admissionDetails"), dict) else dict(lead)
    elif 0 <= service_index < len(services) and isinstance(services[service_index], dict):
        service = dict(services[service_index])
        if str(service.get("serviceType") or "").strip().casefold() != "admission" and not service.get("admissionCourse"):
            raise HTTPException(status_code=404, detail="Admission payment not found")
    else:
        raise HTTPException(status_code=404, detail="Admission payment not found")

    payments = list(service.get("admissionPayments") or [])
    payment_index = next((index for index, item in enumerate(payments) if str(item.get("id") or item.get("_id") or "") == payment_id), None)
    if payment_index is None:
        raise HTTPException(status_code=404, detail="Payment not found")
    amount = _money(payments[payment_index].get("amount") or 0)
    refunded = _admission_refund_decimal_total(payments[payment_index])
    refund_amount = _money(refund.amount)
    if not refund.reason.strip():
        raise HTTPException(status_code=400, detail="A refund reason is required")
    if amount - refunded < refund_amount:
        raise HTTPException(status_code=400, detail="Refund cannot exceed the remaining paid balance")

    entry = {
        "id": str(uuid4()), "amount": float(refund_amount), "date": refund.date.isoformat(),
        "reason": refund.reason.strip(), "reference": refund.reference.strip(),
        "recordedAt": datetime.now(timezone.utc), "recordedById": str(current_user["_id"]),
        "recordedByName": current_user.get("name") or current_user.get("email") or "",
    }
    payment = dict(payments[payment_index])
    payment["refunds"] = [*list(payment.get("refunds") or []), entry]
    payments[payment_index] = payment
    service["admissionPayments"] = payments

    if service_index == -1:
        if isinstance(lead.get("admissionDetails"), dict):
            update_fields = {"admissionDetails": service}
        else:
            update_fields = {"admissionPayments": payments}
    else:
        services[service_index] = service
        update_fields = {"services": services}
    update_fields["updatedAt"] = datetime.now(timezone.utc)
    db.leads.update_one({"_id": lead["_id"]}, {"$set": update_fields})
    db.activities.insert_one({
        "leadId": lead["_id"], "userId": ObjectId(current_user["_id"]), "type": "SYSTEM",
        "body": f"Recorded admission payment refund of {float(refund_amount):.2f} for {payment.get('paymentType') or 'payment'}.",
        "createdAt": datetime.now(timezone.utc),
    })
    return {"refund": entry}

@router.get("/invoices/lead/{lead_id}")
def get_lead_invoices(lead_id: str, service_index: int | None = Query(None, alias="serviceIndex"), current_user = Depends(get_current_user)):
    lead = _scoped_lead(lead_id, current_user)
    invoice_base_query = service_scoped_query({"leadId": ObjectId(lead_id)}, lead, service_index)
    invoice_query = apply_financial_year(invoice_base_query, current_user, "createdAt")
    cursor = db.invoices.find(invoice_query).sort("createdAt", -1)
    invs = []
    for inv in cursor:
        inv["clientEmail"] = _invoice_client_email(inv, lead)
        invs.append(_serialise_invoice(inv))
    return invs

@router.post("/invoices/{invoice_id}/payments")
def add_payment(invoice_id: str, payment: PaymentCreate, current_user = Depends(get_current_user)):
    if current_user.get("role") != "CEO" and not user_has_permission(current_user, "finance", "payment"):
        raise HTTPException(status_code=403, detail="You do not have permission to record payments.")
    invoice = _scoped_invoice(invoice_id, current_user)
        
    if invoice["status"] == "VOID":
        raise HTTPException(status_code=400, detail="Cannot pay void invoice")
    if float(payment.amount) <= 0:
        raise HTTPException(status_code=400, detail="Payment amount must be greater than zero")
    refunded = sum(max(0, float(item.get("amount") or 0)) for item in invoice.get("refunds") or [] if isinstance(item, dict))
    effective_total = max(0, float(invoice.get("totalAmount", 0)) - refunded)
    remaining = max(0, effective_total - float(invoice.get("paidAmount", 0)))
    if float(payment.amount) > remaining:
        raise HTTPException(status_code=400, detail="Payment cannot exceed the remaining invoice balance")
        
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
    if effective_total > 0 and new_paid >= effective_total:
        status = "PAID"
        
    db.invoices.update_one({"_id": ObjectId(invoice_id)}, {
        "$set": {
            "paidAmount": new_paid,
            "status": status,
            "updatedAt": datetime.now(timezone.utc)
        }
    })
    
    return {"message": "Payment recorded"}

def _invoice_pdf_data(invoice, invoice_id):
    if invoice.get("leadId"):
        lead = db.leads.find_one({"_id": invoice["leadId"]})
        if not lead:
            raise HTTPException(status_code=404, detail="Invoice client not found")
    else:
        lead = {
            "fullName": invoice.get("clientName") or "Client",
            "email": invoice.get("deliveryEmail") or invoice.get("clientEmail") or "",
            "phone": invoice.get("clientPhone") or "",
        }
    invoice["issuerCountry"] = invoice.get("issuerCountry") or invoice.get("country") or _issuer_country_for_lead(lead)
    lines = list(db.invoiceLines.find({"invoiceId": ObjectId(invoice_id)}).sort("sortOrder", 1))
    
    return lead, generate_invoice_pdf(invoice, lead, lines)


@router.get("/invoices/{invoice_id}/pdf")
def download_invoice_pdf(invoice_id: str, inline: bool = False, current_user = Depends(get_current_user)):
    invoice = _scoped_invoice(invoice_id, current_user)
    _, pdf_buffer = _invoice_pdf_data(invoice, invoice_id)
    return StreamingResponse(
        pdf_buffer, 
        media_type="application/pdf", 
        headers={"Content-Disposition": ('inline' if inline else 'attachment') + f"; filename={invoice['number']}.pdf"}
    )

@router.post("/invoices/{invoice_id}/send-email")
def send_invoice_email(invoice_id: str, request: InvoiceEmailRequest, current_user=Depends(get_current_user)):
    if current_user.get("role") != "CEO" and not any(
        user_has_permission(current_user, "finance", action) for action in ("entry", "edit", "payment")
    ):
        raise HTTPException(status_code=403, detail="You do not have permission to send invoices.")
    invoice = _scoped_invoice(invoice_id, current_user)
    lead, pdf_buffer = _invoice_pdf_data(invoice, invoice_id)
    saved_recipient = _invoice_client_email(invoice, lead)
    recipient = saved_recipient or (str(request.email) if request.email else "")
    if not recipient:
        raise HTTPException(status_code=400, detail="Enter a valid client email before sending.")
    number = str(invoice.get("number") or "Invoice")
    name = lead.get("fullName") or "Client"
    subject = f"Invoice {number} - Pangaea Pathways"
    message = f"Hello {name},\n\nPlease find invoice {number} attached.\n\nBest regards,\nPangaea Pathways"
    html = "<p>" + escape(message).replace("\n", "<br>") + "</p>"
    attachment = [{"filename": f"{number}.pdf", "content": b64encode(pdf_buffer.getvalue()).decode("ascii")}]
    if not saved_recipient:
        db.invoices.update_one({"_id": invoice["_id"]}, {"$set": {"deliveryEmail": recipient}})
    sent, _ = send_reminder_email(recipient, subject, html, message, attachments=attachment)
    if not sent:
        raise HTTPException(status_code=502, detail="Email delivery was not confirmed. Check the email provider before retrying.")
    return {"message": "Invoice email accepted for delivery.", "recipientEmail": recipient}
