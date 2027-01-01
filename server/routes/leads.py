# """
# Leads route — RBAC enforced:
#   GET  /api/leads        → scoped by role (CEO=all, Director=country, BranchAdmin=branch)
#   POST /api/leads        → CEO, Director, Branch Admin can create
#   PATCH /api/leads/:id   → CEO and Director only (Branch Admin blocked)
#   DELETE /api/leads/:id  → CEO only
# """
# import os
# import shutil
# from html import escape
# from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request
# from fastapi.responses import FileResponse
# from bson import ObjectId
# from datetime import datetime, timezone

# from utils.db import db
# from middleware.auth import get_current_user, get_lead_scope_query
# from models.schemas import LeadCreate, LeadUpdate, LeadTransferRequest, SingleLeadTransferRequest, DuplicateLeadRequest
# from utils.lead_codes import format_lead_code
# from utils.email_utils import send_reminder_email

# UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "public", "uploads")
# os.makedirs(UPLOAD_DIR, exist_ok=True)

# router = APIRouter(prefix="/api/leads", tags=["leads"])


# def _serialize_lead(lead: dict) -> dict:
#     lead["_id"] = str(lead["_id"])
#     lead["branchId"] = str(lead["branchId"]) if lead.get("branchId") else None
#     lead["ownerId"] = str(lead["ownerId"]) if lead.get("ownerId") else None
#     lead["referringPartnerId"] = str(lead["referringPartnerId"]) if lead.get("referringPartnerId") else None
#     if lead.get("createdBy"):
#         lead["createdBy"] = str(lead["createdBy"])
#     return lead


# def _assign_branch_lead_code(lead: dict) -> None:
#     """Assign the next sequence and readable code within the lead's branch."""
#     branch_id = lead.get("branchId")
#     branch = db.branches.find_one({"_id": branch_id}) if branch_id else None
#     latest = db.leads.find_one(
#         {"branchId": branch_id},
#         sort=[("branchSequence", -1)],
#         projection={"branchSequence": 1},
#     )
#     sequence = int(latest.get("branchSequence") or 0) + 1 if latest else 1
#     lead["branchSequence"] = sequence
#     lead["leadCode"] = format_lead_code(branch, sequence)


# def _sync_flat_properties(lead_dict: dict):
#     # 1. Sync phone from phoneNumbers
#     if "phoneNumbers" in lead_dict and lead_dict["phoneNumbers"]:
#         pref = next((p for p in lead_dict["phoneNumbers"] if p.get("isPreferred")), lead_dict["phoneNumbers"][0])
#         code = pref.get("contactCode") or "+91"
#         num = pref.get("contactNumber") or ""
#         lead_dict["phone"] = f"{code} {num}".strip() if num else ""
#         lead_dict["contactCode"] = code
#         lead_dict["contactType"] = pref.get("contactType") or "Personal"
        
#     # 2. Sync email from emailAddresses
#     if "emailAddresses" in lead_dict and lead_dict["emailAddresses"]:
#         pref = next((e for e in lead_dict["emailAddresses"] if e.get("isPreferred")), lead_dict["emailAddresses"][0])
#         lead_dict["email"] = pref.get("emailAddress") or ""
#         lead_dict["emailType"] = pref.get("emailType") or "Personal"
        
#     # 3. Sync address from addresses
#     if "addresses" in lead_dict and lead_dict["addresses"]:
#         pref = next((a for a in lead_dict["addresses"] if a.get("isDefault")), lead_dict["addresses"][0])
#         lead_dict["addressLine1"] = pref.get("addressLine1") or ""
#         lead_dict["addressLine2"] = pref.get("addressLine2") or ""
#         lead_dict["country"] = pref.get("country") or ""
#         lead_dict["state"] = pref.get("state") or ""
#         lead_dict["city"] = pref.get("city") or ""
#         lead_dict["zipcode"] = pref.get("zipcode") or ""
#         lead_dict["addressType"] = pref.get("addressType") or "Permanent"


# # ─── Create Lead ──────────────────────────────────────────────────────────────

# @router.post("")
# async def create_lead(request: Request, lead: LeadCreate, current_user=Depends(get_current_user)):
#     """All roles can create leads, but Branch Admins can only create for their own branch."""
#     lead_dict = lead.model_dump(exclude_unset=True)
#     _sync_flat_properties(lead_dict)

#     # Debug logging
#     try:
#         import json
#         from bson import json_util
#         raw_body = await request.json()
#         debug_path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "lead_debug.txt")
#         with open(debug_path, "w", encoding="utf-8") as f:
#             f.write(json.dumps({
#                 "raw_body": raw_body,
#                 "parsed_lead_dict": lead_dict
#             }, default=json_util.default, indent=2))
#     except Exception as e:
#         print(f"Error in debug logging: {e}")

#     # Branch Admins can only create leads for their own branch
#     if current_user["role"] in ("BRANCH_ADMIN", "ADMIN"):
#         if str(current_user.get("branchId")) != lead.branchId:
#             raise HTTPException(status_code=403, detail="Branch Admins can only create leads for their own branch")

#     # Directors can only create leads for their own branch
#     if current_user["role"] == "DIRECTOR":
#         branch_id = current_user.get("branchId")
#         if branch_id:
#             if str(branch_id) != lead.branchId:
#                 raise HTTPException(status_code=403, detail="Directors can only create leads for their own branch")
#         else:
#             # Fallback for legacy Directors
#             branch = db.branches.find_one({"_id": ObjectId(lead.branchId)})
#             if not branch or branch.get("country") != current_user.get("country"):
#                 raise HTTPException(status_code=403, detail="Directors can only create leads for branches in their country")

#     lead_dict["branchId"] = ObjectId(lead.branchId)
#     if lead.ownerId:
#         lead_dict["ownerId"] = ObjectId(lead.ownerId)
#     if lead.referringPartnerId:
#         lead_dict["referringPartnerId"] = ObjectId(lead.referringPartnerId)

#     lead_dict["createdAt"] = datetime.now(timezone.utc)
#     lead_dict["updatedAt"] = datetime.now(timezone.utc)
#     lead_dict["createdBy"] = current_user["_id"]

#     if lead.consentContact:
#         lead_dict["consentAt"] = datetime.now(timezone.utc)

#     # Assign persistent leadNo
#     max_lead = db.leads.find_one(sort=[("leadNo", -1)])
#     next_lead_no = (max_lead.get("leadNo") or 0) + 1 if max_lead else 1
#     lead_dict["leadNo"] = next_lead_no
#     _assign_branch_lead_code(lead_dict)

#     result = db.leads.insert_one(lead_dict)
#     return {"message": "Lead created successfully", "id": str(result.inserted_id)}


# # ─── List Leads ───────────────────────────────────────────────────────────────

# @router.get("")
# def get_leads(scope: str = "all", current_user=Depends(get_current_user)):
#     """Returns leads scoped to the user's role and scope parameter."""
#     query = get_lead_scope_query(current_user)
#     if scope == "my":
#         query["ownerId"] = current_user["_id"]

#     leads_cursor = db.leads.find(query).sort("createdAt", -1)

#     leads = []
#     for lead in leads_cursor:
#         serialized = _serialize_lead(lead)
#         if serialized.get("ownerId"):
#             owner = db.users.find_one({"_id": ObjectId(serialized["ownerId"])})
#             serialized["ownerName"] = owner.get("name") if owner else "Unassigned"
#         else:
#             serialized["ownerName"] = "Unassigned"
#         leads.append(serialized)
#     return leads


# # ─── Get Single Lead ──────────────────────────────────────────────────────────

# @router.get("/{lead_id}")
# def get_lead(lead_id: str, current_user=Depends(get_current_user)):
#     lead = db.leads.find_one({"_id": ObjectId(lead_id)})
#     if not lead:
#         raise HTTPException(status_code=404, detail="Lead not found")

#     # Verify access scope
#     # If the user is the owner, they can always see it
#     has_access = False
#     if str(lead.get("ownerId")) == str(current_user["_id"]):
#         has_access = True
#     else:
#         role = current_user["role"]
#         if role == "CEO":
#             has_access = True
#         elif role == "DIRECTOR":
#             assigned_branch_id = current_user.get("branchId")
#             if assigned_branch_id:
#                 has_access = str(lead.get("branchId")) == str(assigned_branch_id)
#             else:
#                 branch = db.branches.find_one({"_id": lead.get("branchId")})
#                 has_access = bool(branch and branch.get("country") == current_user.get("country"))
#         elif role in ("BRANCH_ADMIN", "ADMIN"):
#             if str(lead.get("branchId")) == str(current_user.get("branchId")):
#                 has_access = True

#     if not has_access:
#         raise HTTPException(status_code=403, detail="Access denied")

#     serialized = _serialize_lead(lead)
    
#     # Lookup owner name
#     if serialized.get("ownerId"):
#         owner = db.users.find_one({"_id": ObjectId(serialized["ownerId"])})
#         serialized["ownerName"] = owner.get("name") if owner else "Unassigned"
#         serialized["ownerEmail"] = owner.get("email") if owner else ""
#     else:
#         serialized["ownerName"] = "Unassigned"
#         serialized["ownerEmail"] = ""
        
#     # Lookup creator name
#     if serialized.get("createdBy"):
#         creator = db.users.find_one({"_id": ObjectId(serialized["createdBy"])})
#         serialized["creatorName"] = creator.get("name") if creator else "System"
#     else:
#         serialized["creatorName"] = "System"
        
#     # Lookup branch name
#     if serialized.get("branchId"):
#         branch = db.branches.find_one({"_id": ObjectId(serialized["branchId"])})
#         serialized["branchName"] = branch.get("name") if branch else "Unknown"
#     else:
#         serialized["branchName"] = "Unknown"

#     # Fetch related leads sharing the same email or phone (flat or inside lists)
#     phones_to_check = set()
#     if lead.get("phone"):
#         phones_to_check.add(lead["phone"].strip())
#         parts = lead["phone"].split(None, 1)
#         if len(parts) > 1:
#             phones_to_check.add(parts[1].strip())
#     if lead.get("phoneNumbers"):
#         for pn in lead["phoneNumbers"]:
#             num = pn.get("contactNumber")
#             if num:
#                 phones_to_check.add(num.strip())
#                 code = pn.get("contactCode") or ""
#                 if code:
#                     phones_to_check.add(f"{code} {num}".strip())
#                     phones_to_check.add(f"{code}{num}".strip())

#     emails_to_check = set()
#     if lead.get("email"):
#         emails_to_check.add(lead["email"].strip().lower())
#     if lead.get("emailAddresses"):
#         for em in lead["emailAddresses"]:
#             email_val = em.get("emailAddress")
#             if email_val:
#                 emails_to_check.add(email_val.strip().lower())

#     or_clauses = []
#     for email in emails_to_check:
#         or_clauses.append({"email": email})
#         or_clauses.append({"emailAddresses.emailAddress": email})
#     for phone in phones_to_check:
#         or_clauses.append({"phone": phone})
#         or_clauses.append({"phoneNumbers.contactNumber": phone})

#     related_leads = []
#     if or_clauses:
#         related_query = {"$or": or_clauses, **get_lead_scope_query(current_user)}
#         related_cursor = db.leads.find(related_query).sort("createdAt", -1)
#         for r_lead in related_cursor:
#             related_leads.append({
#                 "id": str(r_lead["_id"]),
#                 "productLine": r_lead.get("productLine", "Unknown"),
#                 "fullName": r_lead.get("fullName", "Unknown")
#             })

#     if not any(r["id"] == str(lead["_id"]) for r in related_leads):
#         related_leads.append({
#             "id": str(lead["_id"]),
#             "productLine": lead.get("productLine", "Unknown"),
#             "fullName": lead.get("fullName", "Unknown")
#         })

#     serialized["relatedLeads"] = related_leads
#     return serialized


# @router.post("/{lead_id}/send-reminder")
# def send_client_reminder(lead_id: str, payload: dict, current_user=Depends(get_current_user)):
#     """Send the selected document or fee reminder to an email stored on this lead."""
#     try:
#         lead_oid = ObjectId(lead_id)
#     except Exception:
#         raise HTTPException(status_code=400, detail="Invalid lead ID")

#     lead = db.leads.find_one({"_id": lead_oid})
#     if not lead:
#         raise HTTPException(status_code=404, detail="Lead not found")

#     is_owner = str(lead.get("ownerId")) == str(current_user["_id"])
#     if not is_owner and not db.leads.find_one({"_id": lead_oid, **get_lead_scope_query(current_user)}):
#         raise HTTPException(status_code=403, detail="Access denied")

#     reminder_type = payload.get("reminderType")
#     recipient = (payload.get("recipientEmail") or "").strip().lower()
#     lead_emails = {
#         value.strip().lower()
#         for value in [lead.get("email")] + [item.get("emailAddress") for item in lead.get("emailAddresses", [])]
#         if value and value.strip()
#     }
#     if not recipient or recipient not in lead_emails:
#         raise HTTPException(status_code=400, detail="Choose an email address that belongs to this lead.")
#     if reminder_type not in ("DOCUMENT_REMINDER", "FEE_REMINDER"):
#         raise HTTPException(status_code=400, detail="Choose a valid reminder type.")

#     client_name = escape(lead.get("fullName") or "Client")
#     if reminder_type == "DOCUMENT_REMINDER":
#         subject = "Reminder: Pending document submission — Pangaea Pathways"
#         text_content = f"""Dear {lead.get('fullName') or 'Client'},

# This is a gentle reminder from Pangaea Pathways regarding your pending document submission.

# We have not yet received the following documents from you:

# - Passport
# - Educational Documents
# - Aadhaar Card

# Kindly submit the above documents at the earliest so that we can proceed with the next steps of your application without any delay.

# Please feel free to contact us if you require any assistance.

# Regards,
# Pangaea Pathways"""
#         html_content = f"""<p>Dear {client_name},</p><p>This is a gentle reminder from Pangaea Pathways regarding your pending document submission.</p><p>We have not yet received the following documents from you:</p><ul><li>Passport</li><li>Educational Documents</li><li>Aadhaar Card</li></ul><p>Kindly submit the above documents at the earliest so that we can proceed with the next steps of your application without any delay.</p><p>Please feel free to contact us if you require any assistance.</p><p>Regards,<br>Pangaea Pathways</p>"""
#     else:
#         invoice = db.invoices.find_one(
#             {"leadId": lead_oid, "status": {"$nin": ["PAID", "VOID"]}},
#             sort=[("createdAt", -1)],
#         )
#         line = db.invoiceLines.find_one({"invoiceId": invoice["_id"]}) if invoice else None
#         service = escape((line or {}).get("description") or "Consultation")
#         amount = float(invoice.get("totalAmount", 10000) - invoice.get("paidAmount", 0)) if invoice else 10000
#         currency = (invoice or {}).get("currency", "INR")
#         amount_display = f"₹{amount:,.0f}" if currency == "INR" else f"{currency} {amount:,.2f}"
#         subject = "Reminder: Pending consultation fee — Pangaea Pathways"
#         text_content = f"""Dear {lead.get('fullName') or 'Client'},

# Greetings from Pangaea Pathways.

# This is a formal reminder regarding your pending consultation fee. Kindly review the details below:

# Client Name: {lead.get('fullName') or 'Client'}
# Service: {service}
# Consultation Fee: {amount_display}
# Payment Status: Pending

# We kindly request you to settle the outstanding consultation fee at your earliest convenience to ensure the smooth continuation of your consultation and further services.

# Please confirm once the payment has been completed.

# Regards,
# Pangaea Pathways"""
#         html_content = f"""<p>Dear {client_name},</p><p>Greetings from Pangaea Pathways.</p><p>This is a formal reminder regarding your pending consultation fee. Kindly review the details below:</p><table cellpadding="8" cellspacing="0" border="1" style="border-collapse:collapse;border-color:#d1d5db"><tr><th align="left">Particulars</th><th align="left">Details</th></tr><tr><td>Client Name</td><td>{client_name}</td></tr><tr><td>Service</td><td>{service}</td></tr><tr><td>Consultation Fee</td><td>{amount_display}</td></tr><tr><td>Payment Status</td><td>Pending</td></tr></table><p>We kindly request you to settle the outstanding consultation fee at your earliest convenience to ensure the smooth continuation of your consultation and further services.</p><p>Please confirm once the payment has been completed.</p><p>Regards,<br>Pangaea Pathways</p>"""

#     sent, message = send_reminder_email(recipient, subject, html_content, text_content)
#     if not sent:
#         raise HTTPException(status_code=502, detail=message)

#     db.emailReminders.insert_one({
#         "leadId": lead_oid,
#         "recipientEmail": recipient,
#         "reminderType": reminder_type,
#         "subject": subject,
#         "sentBy": current_user["_id"],
#         "sentAt": datetime.now(timezone.utc),
#     })
#     return {"message": "Reminder email sent successfully.", "recipientEmail": recipient}


# @router.get("/{lead_id}/client-agreement/download")
# def download_client_agreement(lead_id: str, current_user=Depends(get_current_user)):
#     """Download the most recently uploaded Client Agreement PDF for one lead."""
#     try:
#         lead = db.leads.find_one({"_id": ObjectId(lead_id)})
#     except Exception:
#         raise HTTPException(status_code=400, detail="Invalid lead ID")
#     if not lead:
#         raise HTTPException(status_code=404, detail="Lead not found")

#     role = current_user["role"]
#     has_access = role == "CEO"
#     if role == "DIRECTOR":
#         assigned_branch_id = current_user.get("branchId")
#         if assigned_branch_id:
#             has_access = str(lead.get("branchId")) == str(assigned_branch_id)
#         else:
#             branch = db.branches.find_one({"_id": lead.get("branchId")})
#             has_access = bool(branch and branch.get("country") == current_user.get("country"))
#     elif role in ("BRANCH_ADMIN", "ADMIN"):
#         has_access = str(lead.get("branchId")) == str(current_user.get("branchId"))
#     elif str(lead.get("ownerId")) == str(current_user["_id"]):
#         has_access = True

#     if not has_access:
#         raise HTTPException(status_code=403, detail="Access denied")

#     agreement = db.documents.find_one(
#         {"leadId": lead["_id"], "category": "Client Agreement"},
#         sort=[("uploadedAt", -1)],
#     )
#     if not agreement:
#         raise HTTPException(status_code=404, detail="No Client Agreement PDF has been uploaded for this lead")

#     file_path = os.path.join(UPLOAD_DIR, agreement["storedPath"])
#     if not os.path.isfile(file_path):
#         raise HTTPException(status_code=404, detail="Client Agreement file is missing")
#     return FileResponse(path=file_path, filename=agreement.get("originalFileName") or "client-agreement.pdf", media_type="application/pdf")


# # ─── Update Lead ──────────────────────────────────────────────────────────────

# @router.patch("/{lead_id}")
# def update_lead(
#     lead_id: str,
#     updates: LeadUpdate,
#     current_user=Depends(get_current_user)
# ):
#     """
#     CEO: can edit any lead.
#     Director: can only edit leads within their country's branches.
#     Branch Admin: can only edit leads within their own branch.
#     """
#     lead = db.leads.find_one({"_id": ObjectId(lead_id)})
#     if not lead:
#         raise HTTPException(status_code=404, detail="Lead not found")

#     # Directors can only edit leads in their branch
#     if current_user["role"] == "DIRECTOR":
#         branch_id = current_user.get("branchId")
#         if branch_id:
#             if str(lead.get("branchId")) != str(branch_id):
#                 raise HTTPException(status_code=403, detail="Cannot edit leads outside your branch")
#         else:
#             branch = db.branches.find_one({"_id": lead.get("branchId")})
#             if not branch or branch.get("country") != current_user.get("country"):
#                 raise HTTPException(status_code=403, detail="Cannot edit leads outside your country")

#     # Branch Admins/Admins can only edit leads in their own branch
#     if current_user["role"] in ("BRANCH_ADMIN", "ADMIN"):
#         if str(lead.get("branchId")) != str(current_user.get("branchId")):
#             raise HTTPException(status_code=403, detail="Branch Admins can only edit leads in their own branch")

#     update_dict = updates.model_dump(exclude_unset=True)
#     _sync_flat_properties(update_dict)
#     if not update_dict:
#         return {"message": "No updates provided"}

#     if "branchId" in update_dict and update_dict["branchId"]:
#         update_dict["branchId"] = ObjectId(update_dict["branchId"])
#     if "ownerId" in update_dict and update_dict["ownerId"]:
#         update_dict["ownerId"] = ObjectId(update_dict["ownerId"])

#     update_dict["updatedAt"] = datetime.now(timezone.utc)

#     result = db.leads.update_one({"_id": ObjectId(lead_id)}, {"$set": update_dict})
#     if result.matched_count == 0:
#         raise HTTPException(status_code=404, detail="Lead not found")

#     return {"message": "Lead updated successfully"}


# # ─── Delete Lead ──────────────────────────────────────────────────────────────

# @router.delete("/{lead_id}")
# def delete_lead(lead_id: str, current_user=Depends(get_current_user)):
#     """Only CEO can delete leads."""
#     if current_user["role"] != "CEO":
#         raise HTTPException(status_code=403, detail="Only CEO can delete leads")

#     result = db.leads.delete_one({"_id": ObjectId(lead_id)})
#     if result.deleted_count == 0:
#         raise HTTPException(status_code=404, detail="Lead not found")

#     return {"message": "Lead deleted successfully"}


# # ─── Transfer Leads ───────────────────────────────────────────────────────────

# @router.post("/transfer")
# def transfer_leads(req: LeadTransferRequest, current_user=Depends(get_current_user)):
#     """Admin tool to bulk transfer leads between users."""
#     if current_user["role"] not in ("CEO", "DIRECTOR"):
#         raise HTTPException(status_code=403, detail="Only CEO or Director can transfer leads")

#     # Validate destination
#     if not db.users.find_one({"_id": ObjectId(req.destinationUserId)}):
#         raise HTTPException(status_code=404, detail="Destination user not found")
#     if not db.branches.find_one({"_id": ObjectId(req.destinationBranchId)}):
#         raise HTTPException(status_code=404, detail="Destination branch not found")

#     # Build query
#     query = {"ownerId": ObjectId(req.sourceUserId)}
    
#     if current_user["role"] == "DIRECTOR":
#         branch_id = current_user.get("branchId")
#         if branch_id:
#             query["branchId"] = branch_id
#         else:
#             country = current_user.get("country")
#             country_branches = list(db.branches.find({"country": country}, {"_id": 1}))
#             branch_ids = [b["_id"] for b in country_branches]
#             query["branchId"] = {"$in": branch_ids}

#     # If limit is specified, fetch IDs first
#     if req.limit and req.limit > 0:
#         leads = list(db.leads.find(query).limit(req.limit))
#         lead_ids = [lead["_id"] for lead in leads]
#         if not lead_ids:
#             return {"message": "No leads found to transfer", "transferred_count": 0}
#         filter_query = {"_id": {"$in": lead_ids}}
#     else:
#         filter_query = query

#     update_payload = {
#         "$set": {
#             "ownerId": ObjectId(req.destinationUserId),
#             "branchId": ObjectId(req.destinationBranchId),
#             "updatedAt": datetime.now(timezone.utc)
#         }
#     }

#     result = db.leads.update_many(filter_query, update_payload)

#     # Log audit
#     db.activities.insert_one({
#         "action": "LEAD_TRANSFER",
#         "performedBy": current_user["_id"],
#         "sourceUserId": ObjectId(req.sourceUserId),
#         "destinationUserId": ObjectId(req.destinationUserId),
#         "destinationBranchId": ObjectId(req.destinationBranchId),
#         "transferReason": req.transferReason,
#         "count": result.modified_count,
#         "timestamp": datetime.now(timezone.utc)
#     })

#     return {"message": "Leads transferred successfully", "transferred_count": result.modified_count}


# @router.post("/{lead_id}/transfer")
# def transfer_single_lead(
#     lead_id: str,
#     req: SingleLeadTransferRequest,
#     current_user=Depends(get_current_user),
# ):
#     """Transfer one lead directly from its row in the leads list."""
#     if current_user["role"] not in ("CEO", "DIRECTOR"):
#         raise HTTPException(status_code=403, detail="Only CEO or Director can transfer leads")

#     try:
#         lead_oid = ObjectId(lead_id)
#         destination_user_id = ObjectId(req.destinationUserId)
#         destination_branch_id = ObjectId(req.destinationBranchId)
#     except Exception:
#         raise HTTPException(status_code=400, detail="Invalid lead, user, or branch ID")

#     lead = db.leads.find_one({"_id": lead_oid})
#     if not lead:
#         raise HTTPException(status_code=404, detail="Lead not found")
#     destination_user = db.users.find_one({"_id": destination_user_id, "isActive": {"$ne": False}})
#     destination_branch = db.branches.find_one({"_id": destination_branch_id})
#     if not destination_user:
#         raise HTTPException(status_code=404, detail="Active destination user not found")
#     if not destination_branch:
#         raise HTTPException(status_code=404, detail="Destination branch not found")

#     if current_user["role"] == "DIRECTOR":
#         assigned_branch_id = current_user.get("branchId")
#         if assigned_branch_id:
#             if str(lead.get("branchId")) != str(assigned_branch_id):
#                 raise HTTPException(status_code=403, detail="You can only transfer leads in your assigned branch")
#             if str(destination_branch_id) != str(assigned_branch_id):
#                 raise HTTPException(status_code=403, detail="Directors can only transfer leads within their assigned branch")
#         elif destination_branch.get("country") != current_user.get("country"):
#             raise HTTPException(status_code=403, detail="Directors can only transfer leads within their country")

#     if destination_user.get("branchId") and str(destination_user["branchId"]) != str(destination_branch_id):
#         raise HTTPException(status_code=400, detail="Destination user is not assigned to the selected branch")

#     db.leads.update_one(
#         {"_id": lead_oid},
#         {"$set": {
#             "ownerId": destination_user_id,
#             "branchId": destination_branch_id,
#             "updatedAt": datetime.now(timezone.utc),
#         }},
#     )
#     db.activities.insert_one({
#         "action": "LEAD_TRANSFER",
#         "performedBy": current_user["_id"],
#         "leadId": lead_oid,
#         "sourceUserId": lead.get("ownerId"),
#         "destinationUserId": destination_user_id,
#         "destinationBranchId": destination_branch_id,
#         "transferReason": "Quick transfer from leads list",
#         "count": 1,
#         "timestamp": datetime.now(timezone.utc),
#     })
#     return {"message": "Lead transferred successfully"}


# # ─── File Notes Endpoints ───────────────────────────────────────────────────

# @router.get("/{lead_id}/notes")
# def get_lead_notes(lead_id: str, current_user=Depends(get_current_user)):
#     # Verify access to the lead
#     lead = db.leads.find_one({"_id": ObjectId(lead_id)})
#     if not lead:
#         raise HTTPException(status_code=404, detail="Lead not found")
        
#     has_access = False
#     if str(lead.get("ownerId")) == str(current_user["_id"]):
#         has_access = True
#     else:
#         role = current_user["role"]
#         if role == "CEO":
#             has_access = True
#         elif role == "DIRECTOR":
#             branch_id = current_user.get("branchId")
#             if branch_id:
#                 if str(lead.get("branchId")) == str(branch_id):
#                     has_access = True
#             else:
#                 branch = db.branches.find_one({"_id": lead.get("branchId")})
#                 if branch and branch.get("country") == current_user.get("country"):
#                     has_access = True
#         elif role in ("BRANCH_ADMIN", "ADMIN"):
#             if str(lead.get("branchId")) == str(current_user.get("branchId")):
#                 has_access = True

#     if not has_access:
#         raise HTTPException(status_code=403, detail="Access denied")

#     notes_cursor = db.notes.find({"leadId": ObjectId(lead_id)}).sort("createdAt", -1)
    
#     notes = []
#     for note in notes_cursor:
#         note["_id"] = str(note["_id"])
#         note["leadId"] = str(note["leadId"])
#         note["createdBy"] = str(note["createdBy"])
#         notes.append(note)
#     return notes


# @router.post("/{lead_id}/notes")
# async def create_lead_note(
#     lead_id: str,
#     body: str = Form(...),
#     sendToClient: bool = Form(False),
#     sendToAssigned: bool = Form(False),
#     sendToStaff: bool = Form(False),
#     sendToOthers: bool = Form(False),
#     othersEmails: str = Form(None),
#     file: UploadFile = File(None),
#     current_user=Depends(get_current_user)
# ):
#     # Verify access to the lead
#     lead = db.leads.find_one({"_id": ObjectId(lead_id)})
#     if not lead:
#         raise HTTPException(status_code=404, detail="Lead not found")
        
#     has_access = False
#     if str(lead.get("ownerId")) == str(current_user["_id"]):
#         has_access = True
#     else:
#         role = current_user["role"]
#         if role == "CEO":
#             has_access = True
#         elif role == "DIRECTOR":
#             branch_id = current_user.get("branchId")
#             if branch_id:
#                 if str(lead.get("branchId")) == str(branch_id):
#                     has_access = True
#             else:
#                 branch = db.branches.find_one({"_id": lead.get("branchId")})
#                 if branch and branch.get("country") == current_user.get("country"):
#                     has_access = True
#         elif role in ("BRANCH_ADMIN", "ADMIN"):
#             if str(lead.get("branchId")) == str(current_user.get("branchId")):
#                 has_access = True

#     if not has_access:
#         raise HTTPException(status_code=403, detail="Access denied")

#     attachment = None

#     if file and file.filename:
#         # File type validation
#         ext = os.path.splitext(file.filename)[1].lower()
#         allowed_exts = [".png", ".jpg", ".jpeg", ".gif", ".docx", ".doc", ".pdf"]
#         if ext not in allowed_exts:
#             raise HTTPException(status_code=400, detail=f"Unsupported file format. Supported formats: {', '.join(allowed_exts)}")
            
#         # File size validation (2MB limit)
#         contents = await file.read()
#         size_bytes = len(contents)
#         if size_bytes > 2 * 1024 * 1024:
#             raise HTTPException(status_code=400, detail="File exceeds maximum size of 2MB")
            
#         await file.seek(0)
        
#         safe_filename = f"{int(datetime.now().timestamp())}_{file.filename.replace(' ', '_')}"
#         notes_dir = os.path.join(UPLOAD_DIR, "notes", lead_id)
#         os.makedirs(notes_dir, exist_ok=True)
        
#         file_path = os.path.join(notes_dir, safe_filename)
#         with open(file_path, "wb") as buffer:
#             shutil.copyfileobj(file.file, buffer)
            
#         attachment = {
#             "filename": file.filename,
#             "storedPath": f"notes/{lead_id}/{safe_filename}",
#             "size": size_bytes
#         }

#     note_doc = {
#         "leadId": ObjectId(lead_id),
#         "body": body,
#         "sendToClient": sendToClient,
#         "sendToAssigned": sendToAssigned,
#         "sendToStaff": sendToStaff,
#         "sendToOthers": sendToOthers,
#         "othersEmails": othersEmails,
#         "attachment": attachment,
#         "createdAt": datetime.now(timezone.utc),
#         "createdBy": ObjectId(current_user["_id"]),
#         "creatorName": current_user.get("name", "Unknown User")
#     }

#     result = db.notes.insert_one(note_doc)
#     note_id = str(result.inserted_id)

#     # ─── Email dispatch simulations ──────────────────────────────────────────
#     print(f"\n{'='*50}\n[DEV] FILE NOTE CREATED FOR LEAD: {lead.get('fullName')} (ID: {lead_id})")
    
#     if sendToClient:
#         client_email = lead.get("email", "N/A")
#         print(f"[DEV EMAIL] Sent file note to Client ({lead.get('fullName')}) at email: {client_email}")
        
#     if sendToAssigned:
#         owner_id = lead.get("ownerId")
#         if owner_id:
#             owner = db.users.find_one({"_id": ObjectId(owner_id)})
#             owner_email = owner.get("email", "N/A") if owner else "N/A"
#             owner_name = owner.get("name", "N/A") if owner else "N/A"
#             print(f"[DEV EMAIL] Sent file note to Assigned User ({owner_name}) at email: {owner_email}")
#         else:
#             print("[DEV EMAIL] Cannot send to assigned user: lead has no owner assigned.")
            
#     if sendToStaff:
#         # Find all staff members in the same branch
#         branch_id = lead.get("branchId")
#         if branch_id:
#             staff_users = list(db.users.find({"branchId": branch_id}))
#             print(f"[DEV EMAIL] Sent file note to {len(staff_users)} Staff Members of Branch ID {branch_id}")
#             for su in staff_users:
#                 print(f"  - Staff: {su.get('name')} ({su.get('email')})")
#         else:
#             print("[DEV EMAIL] Cannot send to staff: lead has no branchId.")
            
#     if sendToOthers and othersEmails:
#         emails_list = [e.strip() for e in othersEmails.split(",") if e.strip()]
#         print(f"[DEV EMAIL] Sent file note to custom recipients: {', '.join(emails_list)}")
        
#     print(f"{'='*50}\n")

#     # Add activity
#     db.activities.insert_one({
#         "leadId": ObjectId(lead_id),
#         "userId": ObjectId(current_user["_id"]),
#         "type": "FILE_NOTE",
#         "body": f"Added File Note: {body[:100]}...",
#         "createdAt": datetime.now(timezone.utc)
#     })

#     return {"message": "File Note created successfully", "id": note_id}


# @router.get("/notes/download/{note_id}")
# def download_note_attachment(note_id: str, current_user=Depends(get_current_user)):
#     note = db.notes.find_one({"_id": ObjectId(note_id)})
#     if not note:
#         raise HTTPException(status_code=404, detail="Note not found")
        
#     attachment = note.get("attachment")
#     if not attachment:
#         raise HTTPException(status_code=404, detail="No attachment for this note")
        
#     file_path = os.path.join(UPLOAD_DIR, attachment["storedPath"])
#     if not os.path.exists(file_path):
#         raise HTTPException(status_code=404, detail="File missing on disk")
        
#     return FileResponse(path=file_path, filename=attachment["filename"])


# # ─── Duplicate Lead and Service Check Endpoints ──────────────────────────────

# @router.get("/{lead_id}/duplicate-check")
# def check_duplicate_lead(
#     lead_id: str,
#     current_user=Depends(get_current_user)
# ):
#     lead = db.leads.find_one({"_id": ObjectId(lead_id)})
#     if not lead:
#         raise HTTPException(status_code=404, detail="Lead not found")
#     phones_to_check = set()
#     if lead.get("phone"):
#         phones_to_check.add(lead["phone"].strip())
#         parts = lead["phone"].split(None, 1)
#         if len(parts) > 1:
#             phones_to_check.add(parts[1].strip())
#     if lead.get("phoneNumbers"):
#         for pn in lead["phoneNumbers"]:
#             num = pn.get("contactNumber")
#             if num:
#                 phones_to_check.add(num.strip())
#                 code = pn.get("contactCode") or ""
#                 if code:
#                     phones_to_check.add(f"{code} {num}".strip())
#                     phones_to_check.add(f"{code}{num}".strip())

#     emails_to_check = set()
#     if lead.get("email"):
#         emails_to_check.add(lead["email"].strip().lower())
#     if lead.get("emailAddresses"):
#         for em in lead["emailAddresses"]:
#             email_val = em.get("emailAddress")
#             if email_val:
#                 emails_to_check.add(email_val.strip().lower())

#     or_clauses = []
#     for email in emails_to_check:
#         or_clauses.append({"email": email})
#         or_clauses.append({"emailAddresses.emailAddress": email})
#     for phone in phones_to_check:
#         or_clauses.append({"phone": phone})
#         or_clauses.append({"phoneNumbers.contactNumber": phone})
        
#     if not or_clauses:
#         return []
        
#     duplicates = list(db.leads.find({
#         "$or": or_clauses
#     }))
    
#     results = []
#     for d in duplicates:
#         branch_name = "Unknown"
#         if d.get("branchId"):
#             branch = db.branches.find_one({"_id": ObjectId(d["branchId"])})
#             if branch:
#                 branch_name = branch.get("name", "Unknown")
                
#         assignee_name = "Unassigned"
#         if d.get("ownerId"):
#             owner = db.users.find_one({"_id": ObjectId(d["ownerId"])})
#             if owner:
#                 assignee_name = owner.get("name", "Unassigned")
                
#         results.append({
#             "id": str(d["_id"]),
#             "branchName": branch_name,
#             "leadCode": d.get("leadCode") or f"LEAD-{str(d.get('leadNo') or 1).zfill(4)}",
#             "createdAt": d.get("createdAt").isoformat() if isinstance(d.get("createdAt"), datetime) else str(d.get("createdAt")),
#             "service": d.get("productLine", "Unknown"),
#             "assigneeName": assignee_name
#         })
        
#     return results


# @router.post("/{lead_id}/duplicate")
# def duplicate_lead(
#     lead_id: str,
#     req: DuplicateLeadRequest,
#     current_user=Depends(get_current_user)
# ):
#     lead = db.leads.find_one({"_id": ObjectId(lead_id)})
#     if not lead:
#         raise HTTPException(status_code=404, detail="Lead not found")
    
#     new_lead = dict(lead)
#     new_lead.pop("_id", None)
#     max_lead = db.leads.find_one(sort=[("leadNo", -1)])
#     new_lead["leadNo"] = (max_lead.get("leadNo") or 0) + 1 if max_lead else 1
#     _assign_branch_lead_code(new_lead)
    
#     new_lead["productLine"] = req.productLine
#     new_lead["ownerId"] = ObjectId(req.ownerId)
#     new_lead["leadStatus"] = "NEW"
#     new_lead["createdAt"] = datetime.now(timezone.utc)
#     new_lead["updatedAt"] = datetime.now(timezone.utc)
#     new_lead["createdBy"] = current_user["_id"]
    
#     if req.comments:
#         new_lead["notes"] = req.comments
        
#     new_service = {
#         "productLine": req.productLine,
#         "assignTo": str(req.ownerId),
#         "leadStatus": "NEW",
#         "leadQuality": "1",
#         "source": lead.get("source", "WEBSITE"),
#         "comments": req.comments or ""
#     }
#     new_lead["services"] = [new_service]
    
#     result = db.leads.insert_one(new_lead)
#     new_id = str(result.inserted_id)
    
#     # Audit log
#     db.activities.insert_one({
#         "leadId": ObjectId(lead_id),
#         "userId": ObjectId(current_user["_id"]),
#         "type": "SYSTEM",
#         "body": f"Duplicated lead for service {req.productLine}. New Lead ID: {new_id}",
#         "createdAt": datetime.now(timezone.utc)
#     })
    
#     db.activities.insert_one({
#         "leadId": ObjectId(new_id),
#         "userId": ObjectId(current_user["_id"]),
#         "type": "SYSTEM",
#         "body": f"Lead created by duplication from original Lead ID: {lead_id} with service {req.productLine}",
#         "createdAt": datetime.now(timezone.utc)
#     })
    
#     if req.comments:
#         db.notes.insert_one({
#             "leadId": ObjectId(new_id),
#             "body": req.comments,
#             "sendToClient": req.sendEmail,
#             "sendToAssigned": True,
#             "sendToStaff": False,
#             "sendToOthers": False,
#             "createdAt": datetime.now(timezone.utc),
#             "createdBy": ObjectId(current_user["_id"]),
#             "creatorName": current_user.get("name", "Unknown User")
#         })
        
#     if req.followupType:
#         db.activities.insert_one({
#             "leadId": ObjectId(new_id),
#             "userId": ObjectId(current_user["_id"]),
#             "type": req.followupType,
#             "subject": f"Scheduled {req.followupType}",
#             "outcome": "Follow Up Later",
#             "body": req.comments or f"Scheduled followup for service {req.productLine}",
#             "createdAt": datetime.now(timezone.utc)
#         })
        
#     return {"message": "Lead duplicated successfully", "id": new_id}


# # Temporary startup debug dump
# try:
#     import json
#     from bson import json_util
#     leads = list(db.leads.find().sort("createdAt", -1).limit(5))
#     debug_path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "lead_debug.txt")
#     with open(debug_path, "w", encoding="utf-8") as f:
#         f.write(json.dumps(leads, default=json_util.default, indent=2))
#     print(f"SUCCESS: Wrote {len(leads)} leads to lead_debug.txt")
# except Exception as e:
#     print(f"Error in startup debug dump: {e}")
"""
Leads route — RBAC enforced:
  GET  /api/leads        → scoped by role (CEO=all, Director=country, BranchAdmin=branch)
  POST /api/leads        → CEO, Director, Branch Admin can create
  PATCH /api/leads/:id   → CEO and Director only (Branch Admin blocked)
  DELETE /api/leads/:id  → CEO only
"""
import calendar
import base64
import binascii
from copy import deepcopy
import os
import re
import math
import shutil
import logging
from html import escape
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query, Request
from fastapi.responses import FileResponse
from bson import ObjectId
from datetime import date, datetime, timedelta, timezone

from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query, get_personal_lead_query
from utils.lead_transfer import transfer_update
from models.schemas import LeadCreate, LeadUpdate, LeadTransferRequest, SingleLeadTransferRequest, DuplicateLeadRequest, AdmissionServiceUpdate, AdmissionPaymentCreate
from utils.lead_codes import format_lead_code
from utils.email_utils import send_reminder_email
from utils.tra_activity import get_assessment_service_type, is_tra_assessment_body, is_tra_lead, log_tra_activity, normalize_assessment_body
from utils.permissions import is_master_admin, lead_matches_module
from utils.trash import archive_record
from utils.serialization import json_safe as _json_safe
from utils.financial_year import apply_financial_year
from utils.service_scope import service_scoped_query, validate_service_index
import io
from fastapi.responses import StreamingResponse
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
from reportlab.lib.enums import TA_CENTER, TA_LEFT

# NOTE: Vercel serverless functions have a READ-ONLY filesystem except for /tmp.
# /tmp is also EPHEMERAL — files written there are NOT guaranteed to persist
# between invocations/deployments. For real persistence use a proper storage
# service (Vercel Blob, S3, Cloudinary, etc). Using /tmp here only prevents
# the app from crashing on import; it is not a durable file store.
UPLOAD_DIR = os.environ.get("UPLOAD_DIR", "/tmp/uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

router = APIRouter(prefix="/api/leads", tags=["leads"])
MAX_CHECKLIST_PDF_SIZE = 3 * 1024 * 1024

TRA_STAGE_FACTORS = {
    "PSA": 2,
    "JRE": 3,
    "JRWA": 4,
    "JRFA": 2,
}
TRA_PROGRESS_SCHEMA_VERSION = 2


def _normalize_tra_progress_schema(progress: dict) -> dict:
    """Remove retired factor indexes while preserving their history for legacy TRA records."""
    if not isinstance(progress, dict):
        return {}

    normalized = {**progress}
    raw_stages = progress.get("stages")
    stages = dict(raw_stages) if isinstance(raw_stages, dict) else {}
    try:
        schema_version = int(progress.get("schemaVersion") or 1)
    except (TypeError, ValueError):
        schema_version = 1

    if schema_version < TRA_PROGRESS_SCHEMA_VERSION:
        raw_legacy_factors = progress.get("legacyFactors")
        legacy_factors = dict(raw_legacy_factors) if isinstance(raw_legacy_factors, dict) else {}
        for stage_code in ("PSA", "JRFA"):
            raw_stage = stages.get(stage_code)
            stage = dict(raw_stage) if isinstance(raw_stage, dict) else {}
            removed_assessment = stage.pop("1", None)
            outcome_received = stage.pop("2", None)
            if removed_assessment is not None:
                stage_legacy_factors = legacy_factors.get(stage_code)
                legacy_factors[stage_code] = {
                    **(stage_legacy_factors if isinstance(stage_legacy_factors, dict) else {}),
                    "Assessment Conducted": removed_assessment,
                }
            if outcome_received is not None:
                stage["1"] = outcome_received
            stages[stage_code] = stage

        normalized["stages"] = stages
        normalized["schemaVersion"] = TRA_PROGRESS_SCHEMA_VERSION
        if legacy_factors:
            normalized["legacyFactors"] = legacy_factors

    return normalized


def _tra_stage_complete(progress: dict, stage_code: str) -> bool:
    stage = (progress.get("stages") or {}).get(stage_code) or {}
    return all((stage.get(str(index)) or {}).get("status") in ("Completed", "Not Applicable") for index in range(TRA_STAGE_FACTORS[stage_code]))


def _normalized_tra_stage(progress: dict, stage_code: str) -> dict:
    stage = (progress.get("stages") or {}).get(stage_code) or {}
    return {
        str(index): {"status": "Pending", "date": "", "notes": "", **(stage.get(str(index)) or {})}
        for index in range(TRA_STAGE_FACTORS[stage_code])
    }


def _current_tra_stage(progress: dict):
    return next((code for code in TRA_STAGE_FACTORS if not _tra_stage_complete(progress, code)), None)


def _serialize_lead(lead: dict, branch_cache: dict | None = None) -> dict:
    from utils.lead_time import branch_time_zone
    if isinstance(lead.get("traProgress"), dict):
        lead["traProgress"] = _normalize_tra_progress_schema(lead["traProgress"])
    for service in lead.get("services") or []:
        if isinstance(service, dict) and isinstance(service.get("traProgress"), dict):
            service["traProgress"] = _normalize_tra_progress_schema(service["traProgress"])
    if not lead.get("createdTimeZone"):
        branch_id = lead.get("branchId")
        if branch_cache is not None:
            branch = branch_cache.get(str(branch_id)) if branch_id else None
        else:
            try:
                branch = db.branches.find_one({"_id": ObjectId(str(branch_id))}) if branch_id else None
            except Exception:
                branch = None
        try:
            lead["createdTimeZone"] = branch_time_zone(branch)
        except Exception:
            lead["createdTimeZone"] = "UTC"
    if isinstance(lead.get("createdAt"), datetime) and lead["createdAt"].tzinfo is None:
        lead["createdAt"] = lead["createdAt"].replace(tzinfo=timezone.utc)
    lead["_id"] = str(lead["_id"])
    lead["branchId"] = str(lead["branchId"]) if lead.get("branchId") else None
    lead["ownerId"] = str(lead["ownerId"]) if lead.get("ownerId") else None
    lead["referringPartnerId"] = str(lead["referringPartnerId"]) if lead.get("referringPartnerId") else None
    if lead.get("createdBy"):
        lead["createdBy"] = str(lead["createdBy"])
    for field in ("sharedUserIds", "sharedBranchIds"):
        if field in lead:
            values = lead[field] or []
            if not isinstance(values, (list, tuple, set)):
                values = [values]
            lead[field] = [str(value) for value in values]
    return _json_safe(lead)


def _assign_branch_lead_code(lead: dict) -> None:
    """Assign the next sequence and readable code within the lead's branch."""
    branch_id = lead.get("branchId")
    branch = db.branches.find_one({"_id": branch_id}) if branch_id else None
    from utils.lead_time import branch_time_zone
    lead["createdTimeZone"] = branch_time_zone(branch)
    latest = db.leads.find_one(
        {"branchId": branch_id},
        sort=[("branchSequence", -1)],
        projection={"branchSequence": 1},
    )
    sequence = int(latest.get("branchSequence") or 0) + 1 if latest else 1
    lead["branchSequence"] = sequence
    lead["leadCode"] = format_lead_code(branch, sequence)


def _assign_lead_numbers(lead: dict) -> None:
    max_lead = db.leads.find_one(sort=[("leadNo", -1)], projection={"leadNo": 1})
    lead["leadNo"] = (max_lead.get("leadNo") or 0) + 1 if max_lead else 1
    _assign_branch_lead_code(lead)


def _sync_flat_properties(lead_dict: dict):
    # 1. Sync phone from phoneNumbers
    if "phoneNumbers" in lead_dict and lead_dict["phoneNumbers"]:
        pref = next((p for p in lead_dict["phoneNumbers"] if p.get("isPreferred")), lead_dict["phoneNumbers"][0])
        code = pref.get("contactCode") or "+91"
        num = pref.get("contactNumber") or ""
        lead_dict["phone"] = f"{code} {num}".strip() if num else ""
        lead_dict["contactCode"] = code
        lead_dict["contactType"] = pref.get("contactType") or "Personal"

    # 2. Sync email from emailAddresses
    if "emailAddresses" in lead_dict and lead_dict["emailAddresses"]:
        pref = next((e for e in lead_dict["emailAddresses"] if e.get("isPreferred")), lead_dict["emailAddresses"][0])
        lead_dict["email"] = pref.get("emailAddress") or ""
        lead_dict["emailType"] = pref.get("emailType") or "Personal"

    # 3. Sync address from addresses
    if "addresses" in lead_dict and lead_dict["addresses"]:
        pref = next((a for a in lead_dict["addresses"] if a.get("isDefault")), lead_dict["addresses"][0])
        lead_dict["addressLine1"] = pref.get("addressLine1") or ""
        lead_dict["addressLine2"] = pref.get("addressLine2") or ""
        lead_dict["country"] = pref.get("country") or ""
        lead_dict["state"] = pref.get("state") or ""
        lead_dict["city"] = pref.get("city") or ""
        lead_dict["zipcode"] = pref.get("zipcode") or ""
        lead_dict["addressType"] = pref.get("addressType") or "Permanent"


def _lead_identity_values(lead: dict) -> dict:
    emails = set()
    phones = set()
    passports = set()
    raw_name = lead.get("fullName") or " ".join((str(lead.get("firstName") or ""), str(lead.get("lastName") or "")))
    name = re.sub(r"[^a-z0-9]", "", str(raw_name).casefold())
    date_of_birth = str(lead.get("dateOfBirth") or lead.get("dob") or "").strip()
    for value in [lead.get("email"), *[
        item.get("emailAddress") for item in (lead.get("emailAddresses") or [])
        if isinstance(item, dict)
    ]]:
        normalized = str(value or "").strip().casefold()
        if normalized:
            emails.add(normalized)
    for value in [lead.get("phone"), *[
        item.get("contactNumber") for item in (lead.get("phoneNumbers") or [])
        if isinstance(item, dict)
    ]]:
        digits = re.sub(r"\D", "", str(value or ""))
        if len(digits) >= 8:
            phones.add(digits)
    for item in lead.get("phoneNumbers") or []:
        if isinstance(item, dict):
            code = re.sub(r"\D", "", str(item.get("contactCode") or ""))
            number = re.sub(r"\D", "", str(item.get("contactNumber") or ""))
            if len(number) >= 8:
                phones.add(number)
                if code:
                    phones.add(code + number)
    passport = re.sub(r"[^A-Z0-9]", "", str(lead.get("passportNumber") or "").upper())
    if len(passport) >= 5:
        passports.add(passport)
    return {"emails": emails, "phones": phones, "passports": passports, "name": name, "rawName": str(raw_name).strip(), "dateOfBirth": date_of_birth}


def _lead_identity_query(identity: dict) -> dict:
    clauses = []
    for email in identity["emails"]:
        exact_email = {"$regex": f"^\\s*{re.escape(email)}\\s*$", "$options": "i"}
        clauses.extend(({"email": exact_email}, {"emailAddresses.emailAddress": exact_email}))
    for phone in identity["phones"]:
        digit_pattern = r"\D*".join(re.escape(digit) for digit in phone)
        clauses.extend((
            {"phone": {"$regex": digit_pattern}},
            {"phoneNumbers.contactNumber": {"$regex": digit_pattern}},
        ))
    for passport in identity["passports"]:
        passport_pattern = r"[^A-Z0-9]*".join(re.escape(char) for char in passport)
        clauses.extend((
            {"passportNumber": {"$regex": f"^\\s*{passport_pattern}\\s*$", "$options": "i"}},
        ))
    if identity["name"]:
        raw_name = re.sub(r"\s+", " ", identity["rawName"])
        name_pattern = r"^\s*" + r"\s+".join(re.escape(part) for part in raw_name.split()) + r"\s*$"
        clauses.append({"fullName": {"$regex": name_pattern, "$options": "i"}})
    return {"$or": clauses} if clauses else {}


def _same_lead_identity(candidate: dict, identity: dict) -> bool:
    candidate_values = _lead_identity_values(candidate)
    if identity["passports"] & candidate_values["passports"]:
        return True
    if identity["emails"] & candidate_values["emails"]:
        return True
    if any(
        left == right or (min(len(left), len(right)) >= 8 and (left.endswith(right) or right.endswith(left)))
        for left in identity["phones"]
        for right in candidate_values["phones"]
    ):
        return True
    if identity["name"] and identity["name"] == candidate_values["name"] and identity["dateOfBirth"] and identity["dateOfBirth"] == candidate_values["dateOfBirth"]:
        return True
    has_contact_identity = any(identity[key] or candidate_values[key] for key in ("emails", "phones", "passports"))
    return not has_contact_identity and bool(identity["name"] and identity["name"] == candidate_values["name"])


def _lead_has_service(lead: dict, service_type: str, product_line: str, skills_assessment_body: str = "") -> bool:
    if service_type.casefold() in {"tra", "skill assessment"}:
        wanted_body = normalize_assessment_body(skills_assessment_body)
        if not wanted_body:
            return False
        wanted_type = get_assessment_service_type(skills_assessment_body).casefold()
        if wanted_type != service_type.casefold():
            return False
        rows = [lead, *(lead.get("services") or [])]
        return any(
            isinstance(row, dict)
            and normalize_assessment_body(
                row.get("skillsAssessmentBody") or row.get("assessmentBody") or row.get("mainAssessment")
            ) == wanted_body
            for row in rows
        )
    wanted_type = service_type.strip().casefold()
    wanted_line = product_line.strip().casefold()
    rows = [lead, *(lead.get("services") or [])]
    for row in rows:
        if not isinstance(row, dict):
            continue
        row_type = str(row.get("serviceType") or "").strip().casefold()
        row_line = str(
            row.get("admissionSubCourse") or row.get("courseName") or row.get("admissionCourse") or row.get("productLine")
            if wanted_type == "admission" else row.get("productLine") or ""
        ).strip().casefold()
        if row_type == wanted_type and row_line == wanted_line:
            return True
    return False


def _active_lead_candidates(query: dict) -> list[dict]:
    """Find live leads and ignore soft-deleted or archived legacy records."""
    candidates = list(db.leads.find({
        "$and": [query, {"isDeleted": {"$ne": True}}],
    })) if query else []
    if not candidates:
        return []

    candidate_ids = [candidate["_id"] for candidate in candidates]
    candidate_ids.extend(str(value) for value in tuple(candidate_ids))
    archived_ids = {
        str(item.get("originalId"))
        for item in db.trash.find(
            {"originalCollection": "leads", "originalId": {"$in": candidate_ids}},
            {"originalId": 1},
        )
        if item.get("originalId") is not None
    }
    return [candidate for candidate in candidates if str(candidate.get("_id")) not in archived_ids]


def _find_duplicate_service_lead(lead: dict, service_type: str, product_line: str, skills_assessment_body: str = "", exclude_id=None):
    identity = _lead_identity_values(lead)
    query = _lead_identity_query(identity)
    if not query:
        return None
    for candidate in _active_lead_candidates(query):
        if exclude_id and str(candidate.get("_id")) == str(exclude_id):
            continue
        if _same_lead_identity(candidate, identity) and _lead_has_service(candidate, service_type, product_line, skills_assessment_body):
            return candidate
    return None


def _find_duplicate_client_lead(lead: dict, exclude_id=None):
    identity = _lead_identity_values(lead)
    query = _lead_identity_query(identity)
    if not query:
        return None
    for candidate in _active_lead_candidates(query):
        if exclude_id and str(candidate.get("_id")) == str(exclude_id):
            continue
        if _same_lead_identity(candidate, identity):
            return candidate
    return None


def _duplicate_service_error(service_type: str, product_line: str):
    label = "TRA" if service_type.strip().casefold() == "tra" else (product_line or service_type or "requested").strip()
    return HTTPException(
        status_code=409,
        detail=f"This client already has a {label} lead/service. Open the existing lead instead of creating a duplicate.",
    )


def _duplicate_client_error():
    return HTTPException(
        status_code=409,
        detail="This client already has a lead. Open the existing lead and add the service there instead of creating a duplicate.",
    )


# ─── Create Lead ──────────────────────────────────────────────────────────────

@router.post("")
async def create_lead(request: Request, lead: LeadCreate, current_user=Depends(get_current_user)):
    """All roles can create leads, but Branch Admins can only create for their own branch."""
    lead_dict = lead.model_dump(exclude_unset=True)
    _sync_flat_properties(lead_dict)

    # Branch Admins can only create leads for their own branch
    if current_user["role"] in ("BRANCH_ADMIN", "ADMIN"):
        if str(current_user.get("branchId")) != lead.branchId:
            raise HTTPException(status_code=403, detail="Branch Admins can only create leads for their own branch")

    # Directors can only create leads for their own branch
    if current_user["role"] == "DIRECTOR":
        branch_id = current_user.get("branchId")
        if branch_id:
            if str(branch_id) != lead.branchId:
                raise HTTPException(status_code=403, detail="Directors can only create leads for their own branch")
        else:
            # Fallback for legacy Directors
            branch = db.branches.find_one({"_id": ObjectId(lead.branchId)})
            if not branch or branch.get("country") != current_user.get("country"):
                raise HTTPException(status_code=403, detail="Directors can only create leads for branches in their country")

    if _find_duplicate_client_lead(lead_dict):
        raise _duplicate_client_error()

    lead_dict["branchId"] = ObjectId(lead.branchId)
    if lead.ownerId:
        lead_dict["ownerId"] = ObjectId(lead.ownerId)
    if lead.referringPartnerId:
        lead_dict["referringPartnerId"] = ObjectId(lead.referringPartnerId)

    lead_dict["createdAt"] = datetime.now(timezone.utc)
    lead_dict["updatedAt"] = datetime.now(timezone.utc)
    lead_dict["createdBy"] = current_user["_id"]

    if lead.consentContact:
        lead_dict["consentAt"] = datetime.now(timezone.utc)

    if not lead_dict.get("isQuickLead"):
        _assign_lead_numbers(lead_dict)

    result = db.leads.insert_one(lead_dict)
    from utils.student_pipeline import ensure_student_case
    ensure_student_case(db, {**lead_dict, "_id": result.inserted_id}, current_user["_id"])
    return {"message": "Lead created successfully", "id": str(result.inserted_id)}


# ─── List Leads ───────────────────────────────────────────────────────────────

def _parse_document_expiry(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value or "").strip()
    if not text:
        return None
    try:
        return date.fromisoformat(text[:10])
    except ValueError:
        for date_format in ("%d/%m/%Y", "%d-%m-%Y"):
            try:
                return datetime.strptime(text, date_format).date()
            except ValueError:
                continue
    return None


def _add_months(source_date, months):
    month_index = source_date.year * 12 + source_date.month - 1 + months
    year, month = divmod(month_index, 12)
    month += 1
    return date(year, month, min(source_date.day, calendar.monthrange(year, month)[1]))


@router.get("/expiry-alerts/{document_type}")
def get_expiry_alerts(document_type: str, current_user=Depends(get_current_user)):
    """List passports or visas expiring in their reminder window within the user's lead scope."""
    document_type = document_type.strip().casefold()
    if document_type not in {"passport", "visa"}:
        raise HTTPException(status_code=404, detail="Choose passport or visa expiry alerts.")

    today = datetime.now(timezone.utc).date()
    last_day = _add_months(today, 9 if document_type == "passport" else 6)
    projection = {
        "fullName": 1, "firstName": 1, "lastName": 1, "leadNo": 1, "leadCode": 1,
        "passportExpiryDate": 1, "countryOfPassport": 1, "visaExpiryDate": 1,
        "currentVisaType": 1, "visaSubclass": 1, "visaSubClass": 1, "visaType": 1,
        "services": 1, "admissionDetails": 1, "educationDetails": 1, "studyDetails": 1,
    }
    leads = db.leads.find(get_lead_scope_query(current_user), projection)
    results = []

    def add_if_expiring(lead, expiry_value, visa_type=""):
        expiry = _parse_document_expiry(expiry_value)
        if not expiry or expiry < today or expiry > last_day:
            return
        name = lead.get("fullName") or " ".join(
            part for part in (lead.get("firstName"), lead.get("lastName")) if part
        ) or "Unnamed client"
        results.append({
            "_id": str(lead["_id"]),
            "clientName": name,
            "leadNo": lead.get("leadNo"),
            "leadCode": lead.get("leadCode") or "",
            "passportCountry": lead.get("countryOfPassport") or "",
            "expiryDate": expiry.isoformat(),
            "daysRemaining": (expiry - today).days,
            "visaType": visa_type,
        })

    for lead in leads:
        if document_type == "passport":
            add_if_expiring(lead, lead.get("passportExpiryDate"))
            continue

        seen_dates = set()
        sources = [lead]
        sources.extend(item for item in (lead.get("services") or []) if isinstance(item, dict))
        sources.extend(
            item for item in (
                lead.get("admissionDetails"), lead.get("educationDetails"), lead.get("studyDetails")
            ) if isinstance(item, dict)
        )
        for source in sources:
            expiry_value = source.get("visaExpiryDate") or source.get("currentVisaExpiryDate")
            expiry = _parse_document_expiry(expiry_value)
            if not expiry or expiry in seen_dates:
                continue
            seen_dates.add(expiry)
            visa_type = (
                source.get("currentVisaType") or source.get("visaType")
                or source.get("visaSubclass") or source.get("visaSubClass")
                or lead.get("currentVisaType") or lead.get("visaType")
                or lead.get("visaSubclass") or lead.get("visaSubClass") or ""
            )
            add_if_expiring(lead, expiry, visa_type)

    results.sort(key=lambda item: (item["expiryDate"], item["clientName"].casefold(), item["_id"]))
    return results


def _module_candidate_query(module: str):
    if module == "tra":
        service_type = {"$regex": r"^tra", "$options": "i"}
        tra_bodies = {"$in": ["TRA Trades Recognition Australia", "TRA Trades", "TRA"]}
        return {"$or": [
            {"serviceType": service_type}, {"preferredVisa": service_type},
            {"services": service_type},
            {"services.serviceType": service_type}, {"services.preferredVisa": service_type},
            {"skillsAssessmentBody": tra_bodies}, {"assessmentBody": tra_bodies}, {"mainAssessment": tra_bodies},
            {"services.skillsAssessmentBody": tra_bodies}, {"services.assessmentBody": tra_bodies}, {"services.mainAssessment": tra_bodies},
            {"traDetails.skillsAssessmentBody": tra_bodies}, {"traDetails.assessmentBody": tra_bodies}, {"traDetails.mainAssessment": tra_bodies},
        ]}
    if module == "skill_assessment":
        assessment_type = {"$regex": r"skill.?assessment|^tra", "$options": "i"}
        body_present = {"$exists": True, "$nin": [None, ""]}
        return {"$or": [
            {"serviceType": assessment_type}, {"preferredVisa": assessment_type},
            {"services.serviceType": assessment_type}, {"services.preferredVisa": assessment_type},
            {"skillsAssessmentBody": body_present}, {"assessmentBody": body_present}, {"mainAssessment": body_present},
            {"services.skillsAssessmentBody": body_present}, {"services.assessmentBody": body_present}, {"services.mainAssessment": body_present},
            {"traDetails.skillsAssessmentBody": body_present}, {"traDetails.assessmentBody": body_present}, {"traDetails.mainAssessment": body_present},
        ]}
    return None


def _quick_lead_query():
    # Older Quick Leads were saved before the explicit marker was introduced.
    return {"$or": [
        {"isQuickLead": True},
        {"isQuickLead": {"$exists": False}, "source": {"$in": [None, ""]},
         "serviceType": {"$in": [None, ""]}, "preferredVisa": {"$in": [None, ""]},
         "productLine": {"$in": [None, ""]}, "services.0": {"$exists": False}},
    ]}


@router.get("")
def get_leads(scope: str = "all", view: str = "full", module: str | None = None, quickOnly: bool = False, excludeQuick: bool = False, current_user=Depends(get_current_user)):
    """Returns leads scoped to the user's role and scope parameter."""
    query = {"$and": [get_lead_scope_query(current_user), {"isDeleted": {"$ne": True}}]}
    quick_lead_query = _quick_lead_query()
    if quickOnly:
        query["$and"].append(quick_lead_query)
    if excludeQuick:
        query["$and"].append({"$nor": [quick_lead_query]})
    # A CEO retains oversight of a lead after assigning it to another user.
    # Do not hide transferred leads when the CEO happens to be on "My Leads".
    if scope == "my" and current_user.get("role") != "CEO":
        query = {"$and": [query, get_personal_lead_query(current_user)]}
    if module == "admissions":
        view = "admissions"
    if view == "admissions":
        admission_query = {"$or": [
            {"services": {"$elemMatch": {"$or": [
                {"serviceType": {"$regex": "^admission$", "$options": "i"}},
                {"admissionCourse": {"$exists": True, "$nin": [None, ""]}},
            ]}}},
            {"$and": [
                {"admissionDeletedAt": {"$in": [None, "", False]}},
                {"$or": [
                    {"serviceType": {"$regex": "^admission$", "$options": "i"}},
                    {"admissionCourse": {"$exists": True, "$nin": [None, ""]}},
                    {"admissionDetails": {"$exists": True}},
                ]},
            ]},
        ]}
        query = {"$and": [query, admission_query]} if query else admission_query
    module_query = _module_candidate_query(module) if module in {"tra", "skill_assessment"} else None
    if module_query:
        query = {"$and": [query, module_query]} if query else module_query
    if view not in {"lookup", "email-lookup"}:
        query = apply_financial_year(query, current_user, "createdAt")

    # The list view does not need large profile fields such as document files,
    # notes, or payment history. Keep the default response complete for the
    # other CRM pages that use this endpoint.
    summary_fields = (
        "leadNo leadCode fullName firstName lastName email emailAddresses phone phoneNumbers "
        "productLine serviceType preferredVisa serviceName customServiceName workPermitType "
        "skillsAssessmentBody assessmentBody mainAssessment currency serviceFee serviceFees totalServiceFee totalServiceFees feeAmount "
        "collegeName college courseName course courseTitle programName institutionName institution providerName qualification "
        "admissionCourse admissionSubCourse admissionStatus admissionServiceType admissionDeletedAt intakeDate campus campusName studyCampus admissionCreatedAt "
        "currentVisaType visaSubclass visaSubClass visaType visa visaExpiryDate traProgress skillAssessmentProgress stage currentStage "
        "leadStatus source leadQuality createdAt createdTimeZone branchId ownerId isQuickLead"
    ).split()
    projection = {field: 1 for field in summary_fields} if view == "summary" else None
    if view in {"lookup", "email-lookup"}:
        projection = {field: 1 for field in ("fullName", "country", "leadCode", "isDeleted")}
        if view == "email-lookup":
            projection["email"] = 1
            projection.update({"emailAddresses.emailAddress": 1, "emailAddresses.isPreferred": 1})
    elif projection is not None:
        detail_fields = (
            "collegeName college institutionName institution providerName courseName course courseTitle programName qualification "
            "englishExam englishExamCountry admissionCountry "
            "admissionCourse admissionSubCourse admissionStatus studentStatus offerStatus intakeDate campus campusName studyCampus location "
            "serviceFee serviceFees totalServiceFee totalServiceFees feeAmount currentVisaType visaSubclass "
            "visaSubClass visaType visa"
        ).split()
        nested_fields = [
            f"{parent}.{field}"
            for parent in ("services", "educationDetails", "studyDetails", "admissionDetails", "traDetails")
            for field in detail_fields
        ]
        nested_fields.extend((
            "services.serviceType", "services.productLine", "services.skillsAssessmentBody",
            "services.preferredVisa",
            "services.assessmentBody", "services.mainAssessment",
            "services.customServiceName", "services.workPermitType", "services.qualification",
            "traDetails.serviceType", "traDetails.preferredVisa", "traDetails.skillsAssessmentBody",
            "traDetails.assessmentBody", "traDetails.mainAssessment",
        ))
        projection.update({field: 1 for field in nested_fields})
    elif view == "admissions":
        # Admissions only needs student/contact fields and admission-course
        # details. Keep full lead profiles, documents, notes, and unrelated
        # services out of this list response.
        contact_fields = "fullName firstName lastName leadNo leadCode phone phoneNumbers email emailAddresses createdAt".split()
        detail_fields = (
            "serviceType admissionDeletedAt admissionCourse admissionSubCourse admissionStatus admissionServiceType admissionServiceOther "
            "studentStatus offerStatus intakeDate intake courseStartDate startDate courseDurationMonths "
            "durationMonths courseDuration duration collegeName college institutionName institution "
            "providerName courseName course courseTitle programName productLine campus campusName "
            "studyCampus location qualification admissionCreatedAt dateOfBirth dob currentVisaType currentVisaDetails "
            "visaType visaExpiryDate currentVisaExpiryDate tuitionFees tuitionFee materialFees materialsFee "
            "scholarship scholarshipAmount discount discountAmount flyVisaNetFees flyVisaFees "
            "collegeNetFees netCollegeFees paymentCurrency currency"
        ).split()
        projection = {field: 1 for field in contact_fields + detail_fields}
        for parent in ("services", "admissionDetails", "educationDetails", "studyDetails"):
            projection.update({f"{parent}.{field}": 1 for field in detail_fields})
    lead_documents = list(db.leads.find(query, projection).sort("createdAt", -1))
    if lead_documents:
        lead_ids = [lead["_id"] for lead in lead_documents]
        lead_ids.extend(str(value) for value in tuple(lead_ids))
        archived_ids = {
            str(item.get("originalId"))
            for item in db.trash.find(
                {"originalCollection": "leads", "originalId": {"$in": lead_ids}},
                {"originalId": 1},
            )
            if item.get("originalId") is not None
        }
        if archived_ids:
            lead_documents = [lead for lead in lead_documents if str(lead.get("_id")) not in archived_ids]
    if module in {"tra", "skill_assessment"}:
        lead_documents = [lead for lead in lead_documents if lead_matches_module(lead, module)]
    if view in {"lookup", "email-lookup"}:
        return [{
            "_id": str(lead["_id"]),
            "fullName": lead.get("fullName"),
            "country": lead.get("country"),
            "leadCode": lead.get("leadCode"),
            "isDeleted": lead.get("isDeleted"),
            **({
                "email": lead.get("email"),
                "emailAddresses": [
                    {"emailAddress": item.get("emailAddress"), "isPreferred": bool(item.get("isPreferred"))}
                    for item in (lead.get("emailAddresses") or [])
                    if isinstance(item, dict) and item.get("emailAddress")
                ],
            } if view == "email-lookup" else {}),
        } for lead in lead_documents]

    # Resolve owners and branches in batches rather than issuing two queries
    # per lead. Accept both ObjectId and string references from legacy records.
    owner_refs = set()
    branch_refs = set()
    for lead in lead_documents:
        for value, refs in ((lead.get("ownerId"), owner_refs), (lead.get("branchId"), branch_refs)):
            if value is None or isinstance(value, (dict, list, tuple)):
                continue
            refs.add(value)
            try:
                object_id = ObjectId(str(value))
                refs.add(object_id)
            except Exception:
                pass

    owners_by_id = {
        str(owner["_id"]): owner
        for owner in db.users.find({"_id": {"$in": list(owner_refs)}}, {"name": 1})
    } if owner_refs else {}
    branches_by_id = {
        str(branch["_id"]): branch
        for branch in db.branches.find({"_id": {"$in": list(branch_refs)}}, {"country": 1, "name": 1, "city": 1, "state": 1})
    } if branch_refs else {}

    leads = []
    for lead in lead_documents:
        try:
            serialized = _serialize_lead(lead, branch_cache=branches_by_id)
        except Exception:
            logging.exception("Could not fully serialize lead %s; returning its basic details", lead.get("_id"))
            serialized = _json_safe({
                "_id": lead.get("_id"),
                "leadNo": lead.get("leadNo"),
                "leadCode": lead.get("leadCode"),
                "fullName": lead.get("fullName") or "Unnamed client",
                "firstName": lead.get("firstName"),
                "lastName": lead.get("lastName"),
                "email": lead.get("email"),
                "phone": lead.get("phone"),
                "productLine": lead.get("productLine"),
                "serviceType": lead.get("serviceType"),
                "preferredVisa": lead.get("preferredVisa"),
                "leadStatus": lead.get("leadStatus"),
                "source": lead.get("source"),
                "createdAt": lead.get("createdAt"),
                "branchId": lead.get("branchId"),
                "ownerId": lead.get("ownerId"),
                "services": [],
            })
        owner = owners_by_id.get(serialized.get("ownerId"))
        serialized["ownerName"] = owner.get("name") if owner else "Unassigned"
        leads.append(serialized)
    return leads


# ─── Get Single Lead ──────────────────────────────────────────────────────────

@router.post("/{lead_id}/promote-quick")
def promote_quick_lead(lead_id: str, current_user=Depends(get_current_user)):
    if not ObjectId.is_valid(lead_id):
        raise HTTPException(status_code=404, detail="Quick Lead not found")
    query = {"$and": [
        {"_id": ObjectId(lead_id), "isDeleted": {"$ne": True}},
        get_lead_scope_query(current_user),
        _quick_lead_query(),
    ]}
    lead = db.leads.find_one(query, {"branchId": 1})
    if not lead:
        raise HTTPException(status_code=404, detail="Quick Lead not found or already transferred")
    numbering = {"branchId": lead.get("branchId")}
    _assign_lead_numbers(numbering)
    now = datetime.now(timezone.utc)
    result = db.leads.update_one(query, {"$set": {
        **{key: numbering[key] for key in ("leadNo", "leadCode", "branchSequence", "createdTimeZone")},
        "isQuickLead": False,
        "updatedAt": now,
        "promotedFromQuickAt": now,
        "promotedFromQuickBy": current_user["_id"],
    }})
    if not result.matched_count:
        raise HTTPException(status_code=404, detail="Quick Lead not found or already transferred")
    return {"message": "Quick Lead transferred to All Leads", "id": lead_id}


@router.delete("/{lead_id}/quick")
def delete_quick_lead(lead_id: str, current_user=Depends(get_current_user)):
    if not ObjectId.is_valid(lead_id):
        raise HTTPException(status_code=404, detail="Quick Lead not found")
    lead = db.leads.find_one({"$and": [
        {"_id": ObjectId(lead_id), "isDeleted": {"$ne": True}},
        get_lead_scope_query(current_user),
        _quick_lead_query(),
    ]})
    if not lead:
        raise HTTPException(status_code=404, detail="Quick Lead not found")
    archive_record("leads", lead, "Leads", "Quick Lead", current_user, lead.get("fullName") or "Unnamed Quick Lead")
    return {"message": "Quick Lead moved to Trash"}


@router.get("/{lead_id}")
def get_lead(lead_id: str, current_user=Depends(get_current_user)):
    lead = db.leads.find_one({"_id": ObjectId(lead_id)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    # Assigned owners can open their own lead even when its branch differs
    # from the branch currently selected in their session.
    is_owner = str(lead.get("ownerId") or "") == str(current_user.get("_id") or "")
    has_access = is_owner or db.leads.find_one({"_id": lead["_id"], **get_lead_scope_query(current_user)}, {"_id": 1})

    if not has_access:
        raise HTTPException(status_code=403, detail="Access denied")

    serialized = _serialize_lead(lead)

    # Lookup owner name
    if serialized.get("ownerId"):
        owner = db.users.find_one({"_id": ObjectId(serialized["ownerId"])})
        serialized["ownerName"] = owner.get("name") if owner else "Unassigned"
        serialized["ownerEmail"] = owner.get("email") if owner else ""
    else:
        serialized["ownerName"] = "Unassigned"
        serialized["ownerEmail"] = ""

    # Lookup creator name
    if serialized.get("createdBy"):
        creator = db.users.find_one({"_id": ObjectId(serialized["createdBy"])})
        serialized["creatorName"] = creator.get("name") if creator else "System"
    else:
        serialized["creatorName"] = "System"

    # Lookup branch name
    if serialized.get("branchId"):
        branch = db.branches.find_one({"_id": ObjectId(serialized["branchId"])})
        serialized["branchName"] = branch.get("name") if branch else "Unknown"
    else:
        serialized["branchName"] = "Unknown"

    # Fetch related leads sharing the same email or phone (flat or inside lists)
    phones_to_check = set()
    if lead.get("phone"):
        phones_to_check.add(lead["phone"].strip())
        parts = lead["phone"].split(None, 1)
        if len(parts) > 1:
            phones_to_check.add(parts[1].strip())
    if lead.get("phoneNumbers"):
        for pn in lead["phoneNumbers"]:
            num = pn.get("contactNumber")
            if num:
                phones_to_check.add(num.strip())
                code = pn.get("contactCode") or ""
                if code:
                    phones_to_check.add(f"{code} {num}".strip())
                    phones_to_check.add(f"{code}{num}".strip())

    emails_to_check = set()
    if lead.get("email"):
        emails_to_check.add(lead["email"].strip().lower())
    if lead.get("emailAddresses"):
        for em in lead["emailAddresses"]:
            email_val = em.get("emailAddress")
            if email_val:
                emails_to_check.add(email_val.strip().lower())

    or_clauses = []
    for email in emails_to_check:
        or_clauses.append({"email": email})
        or_clauses.append({"emailAddresses.emailAddress": email})
    for phone in phones_to_check:
        or_clauses.append({"phone": phone})
        or_clauses.append({"phoneNumbers.contactNumber": phone})

    related_leads = []
    if or_clauses:
        related_query = {"$and": [{"$or": or_clauses}, get_lead_scope_query(current_user)]}
        related_cursor = db.leads.find(related_query).sort("createdAt", -1)
        for r_lead in related_cursor:
            related_leads.append({
                "id": str(r_lead["_id"]),
                "productLine": r_lead.get("productLine", "Unknown"),
                "serviceType": r_lead.get("serviceType") or r_lead.get("preferredVisa") or "",
                "preferredVisa": r_lead.get("preferredVisa"),
                "visaType": r_lead.get("visaType"),
                "assessmentBody": r_lead.get("assessmentBody") or r_lead.get("mainAssessment"),
                "admissionCourse": r_lead.get("admissionCourse"),
                "admissionSubCourse": r_lead.get("admissionSubCourse"),
                "courseName": r_lead.get("courseName"),
                "customServiceName": r_lead.get("customServiceName"),
                "skillsAssessmentBody": r_lead.get("skillsAssessmentBody"),
                "englishExam": r_lead.get("englishExam"),
                "englishExamCountry": r_lead.get("englishExamCountry"),
                "services": [
                    {key: service[key] for key in (
                        "productLine", "serviceType", "preferredVisa", "skillsAssessmentBody", "assessmentBody",
                        "customServiceName", "workPermitType", "admissionCourse", "admissionSubCourse", "admissionCountry", "courseName", "englishExam", "englishExamCountry",
                    ) if key in service}
                    for service in (r_lead.get("services") or [])
                    if isinstance(service, dict)
                ],
                "fullName": r_lead.get("fullName", "Unknown"),
                "leadCode": r_lead.get("leadCode") or f"LEAD-{str(r_lead.get('leadNo') or 1).zfill(4)}"
            })

    if not any(r["id"] == str(lead["_id"]) for r in related_leads):
        related_leads.append({
            "id": str(lead["_id"]),
            "productLine": lead.get("productLine", "Unknown"),
            "serviceType": lead.get("serviceType") or lead.get("preferredVisa") or "",
            "preferredVisa": lead.get("preferredVisa"),
            "visaType": lead.get("visaType"),
            "assessmentBody": lead.get("assessmentBody") or lead.get("mainAssessment"),
            "admissionCourse": lead.get("admissionCourse"),
            "admissionSubCourse": lead.get("admissionSubCourse"),
            "courseName": lead.get("courseName"),
            "customServiceName": lead.get("customServiceName"),
            "skillsAssessmentBody": lead.get("skillsAssessmentBody"),
            "englishExam": lead.get("englishExam"),
            "englishExamCountry": lead.get("englishExamCountry"),
            "services": [
                {key: service[key] for key in (
                    "productLine", "serviceType", "preferredVisa", "skillsAssessmentBody", "assessmentBody",
                    "customServiceName", "workPermitType", "admissionCourse", "admissionSubCourse", "admissionCountry", "courseName", "englishExam", "englishExamCountry",
                ) if key in service}
                for service in (lead.get("services") or [])
                if isinstance(service, dict)
            ],
            "fullName": lead.get("fullName", "Unknown"),
            "leadCode": lead.get("leadCode") or f"LEAD-{str(lead.get('leadNo') or 1).zfill(4)}"
        })

    serialized["relatedLeads"] = related_leads
    # Related lead/service values can contain legacy BSON ObjectIds even
    # though the primary lead has already been normalized by _serialize_lead.
    # Normalize the complete payload before FastAPI's JSON encoder sees it.
    return _json_safe(serialized)


@router.post("/{lead_id}/send-reminder")
def send_client_reminder(lead_id: str, payload: dict, current_user=Depends(get_current_user)):
    """Send the selected document or fee reminder to an email stored on this lead."""
    try:
        lead_oid = ObjectId(lead_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid lead ID")

    lead = db.leads.find_one({"_id": lead_oid})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    is_owner = str(lead.get("ownerId")) == str(current_user["_id"])
    if not is_owner and not db.leads.find_one({"_id": lead_oid, **get_lead_scope_query(current_user)}):
        raise HTTPException(status_code=403, detail="Access denied")

    reminder_type = payload.get("reminderType")
    recipient = (payload.get("recipientEmail") or "").strip().lower()
    lead_emails = {
        value.strip().lower()
        for value in [lead.get("email")] + [item.get("emailAddress") for item in lead.get("emailAddresses", [])]
        if value and value.strip()
    }
    if not recipient or recipient not in lead_emails:
        raise HTTPException(status_code=400, detail="Choose an email address that belongs to this lead.")
    if reminder_type not in ("DOCUMENT_REMINDER", "DOCUMENT_CHECKLIST", "FEE_REMINDER"):
        raise HTTPException(status_code=400, detail="Choose a valid reminder type.")

    attachments = []
    attachment_filename = None
    if reminder_type == "DOCUMENT_CHECKLIST":
        items = []
        raw_filename = payload.get("attachmentName")
        encoded_content = payload.get("attachmentContent")
        if not isinstance(raw_filename, str) or not isinstance(encoded_content, str) or not encoded_content:
            raise HTTPException(status_code=400, detail="Choose a PDF file to attach to the checklist email.")
        attachment_filename = os.path.basename(raw_filename.replace("\\", "/")).strip()
        if (not attachment_filename.lower().endswith(".pdf") or len(attachment_filename) > 180
                or any(ord(character) < 32 or ord(character) == 127 for character in attachment_filename)):
            raise HTTPException(status_code=400, detail="Choose a valid PDF file with a filename up to 180 characters.")
        if len(encoded_content) > 4 * ((MAX_CHECKLIST_PDF_SIZE + 2) // 3):
            raise HTTPException(status_code=413, detail="The checklist PDF must be 3 MB or smaller.")
        try:
            pdf_content = base64.b64decode(encoded_content, validate=True)
        except (binascii.Error, ValueError):
            raise HTTPException(status_code=400, detail="The uploaded PDF could not be read. Please choose it again.")
        if len(pdf_content) > MAX_CHECKLIST_PDF_SIZE:
            raise HTTPException(status_code=413, detail="The checklist PDF must be 3 MB or smaller.")
        if not pdf_content.startswith(b"%PDF-"):
            raise HTTPException(status_code=400, detail="The selected file is not a valid PDF.")
        attachments.append({
            "filename": attachment_filename,
            "content": base64.b64encode(pdf_content).decode("ascii"),
        })
    else:
        items = payload.get("pendingItems")
        if (not isinstance(items, list) or not 1 <= len(items) <= 50
                or any(not isinstance(item, str) or not item.strip() or len(item) > 300 for item in items)):
            raise HTTPException(status_code=400, detail="Add between 1 and 50 pending items, each up to 300 characters.")
        items = list(dict.fromkeys(item.strip() for item in items))
    is_document_reminder = reminder_type in ("DOCUMENT_REMINDER", "DOCUMENT_CHECKLIST")
    category = "documents" if is_document_reminder else "fees"
    subject = (attachment_filename
               if reminder_type == "DOCUMENT_CHECKLIST" else f"Reminder: Pending {category} - Pangaea Pathways")
    client_name = lead.get("fullName") or "Client"
    introduction = f"Please review the following pending {category} for your application:"
    action = ("Please find the complete Australian Visitor Visa (Subclass 600) document checklist attached as a PDF."
              if reminder_type == "DOCUMENT_CHECKLIST" else
              "Kindly submit the listed documents so we can proceed with your application."
              if reminder_type == "DOCUMENT_REMINDER" else
              "Kindly settle the listed outstanding fees and confirm once payment is complete.")
    item_text = "\n".join(f"- {item}" for item in items)
    item_html = "".join(f"<li>{escape(item)}</li>" for item in items)
    text_content = f"Dear {client_name},\n\n{introduction}\n\n{item_text}\n\n{action}\n\nPlease contact us if you need assistance.\n\nRegards,\nPangaea Pathways"
    html_content = f"<p>Dear {escape(client_name)},</p><p>{introduction}</p><ul>{item_html}</ul><p>{action}</p><p>Please contact us if you need assistance.</p><p>Regards,<br>Pangaea Pathways</p>"

    if reminder_type == "DOCUMENT_REMINDER":
        from utils.reminder_template import pending_documents_email
        html_content = pending_documents_email(client_name, items)
    elif reminder_type == "DOCUMENT_CHECKLIST":
        from utils.reminder_template import visitor_visa_checklist_email
        application_type = " ".join(str(payload.get("applicationType") or "").split())
        if not application_type:
            application_type = next((str(lead.get(key) or "").strip() for key in (
                "currentVisaType", "preferredVisa", "visaType", "serviceType", "productLine"
            ) if str(lead.get(key) or "").strip().casefold() not in ("other", "unknown")), "application")
        application_type = " ".join(application_type.split())[:160]
        subject = f"Document Checklist for {application_type} - Pangaea Pathways"
        html_content, text_content = visitor_visa_checklist_email(client_name, attachment_filename, application_type)
    else:
        from utils.fee_reminder_template import outstanding_fees_email
        selected_numbers = [item.split(":", 1)[0].strip() for item in items]
        invoices = list(db.invoices.find({"leadId": {"$in": [lead_oid, str(lead_oid)]}, "number": {"$in": selected_numbers}}))
        try:
            html_content, text_content = outstanding_fees_email(client_name, items, invoices, payload.get("feeDetails"))
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error))
    if attachments:
        sent, message = send_reminder_email(recipient, subject, html_content, text_content, attachments=attachments)
    else:
        sent, message = send_reminder_email(recipient, subject, html_content, text_content)
    if not sent:
        raise HTTPException(status_code=502, detail=message)

    db.emailReminders.insert_one({
        "leadId": lead_oid,
        "recipientEmail": recipient,
        "reminderType": reminder_type,
        "pendingItems": items,
        "attachmentNames": [attachment["filename"] for attachment in attachments],
        "subject": subject,
        "sentBy": current_user["_id"],
        "sentAt": datetime.now(timezone.utc),
    })
    if is_tra_lead(lead):
        label = "documents" if is_document_reminder else "fees"
        activity = ("Visitor Visa (Subclass 600) document checklist sent"
                    if reminder_type == "DOCUMENT_CHECKLIST" else f"TRA reminder sent for pending {label}")
        activity_details = f": {', '.join(items)}" if items else f": {attachment_filename} attached"
        log_tra_activity(
            lead_oid, current_user["_id"],
            f"{activity}{activity_details}",
            "TRA_REMINDER",
        )
    return {"message": "Reminder email sent successfully.", "recipientEmail": recipient}


@router.get("/{lead_id}/client-agreement/download")
def download_client_agreement(lead_id: str, current_user=Depends(get_current_user)):
    """Download the most recently uploaded Client Agreement PDF for one lead."""
    try:
        lead = db.leads.find_one({"_id": ObjectId(lead_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid lead ID")
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    role = current_user["role"]
    has_access = db.leads.find_one({"_id": lead["_id"], **get_lead_scope_query(current_user)}, {"_id": 1})

    if not has_access:
        raise HTTPException(status_code=403, detail="Access denied")

    agreement = db.documents.find_one(
        {"leadId": lead["_id"], "category": "Client Agreement"},
        sort=[("uploadedAt", -1)],
    )
    if not agreement:
        raise HTTPException(status_code=404, detail="No Client Agreement PDF has been uploaded for this lead")

    if agreement.get("gridFsId"):
        from routes.documents import agreement_bytes
        from fastapi.responses import Response
        return Response(content=agreement_bytes(agreement), media_type="application/pdf",
                        headers={"Content-Disposition": 'attachment; filename="client-agreement.pdf"'})
    file_path = os.path.join(UPLOAD_DIR, agreement["storedPath"])
    if not os.path.isfile(file_path):
        raise HTTPException(status_code=404, detail="Client Agreement file is missing")
    return FileResponse(path=file_path, filename=agreement.get("originalFileName") or "client-agreement.pdf", media_type="application/pdf")


# ─── Lead Summary PDF Download ────────────────────────────────────────────────

@router.get("/{lead_id}/summary-pdf")
def download_lead_summary_pdf(lead_id: str, current_user=Depends(get_current_user)):
    """Generate and download a PDF summary of all lead details."""
    try:
        lead = db.leads.find_one({"_id": ObjectId(lead_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid lead ID")
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    # Access control
    role = current_user["role"]
    has_access = db.leads.find_one({"_id": lead["_id"], **get_lead_scope_query(current_user)}, {"_id": 1})

    if not has_access:
        raise HTTPException(status_code=403, detail="Access denied")

    # Fetch related info
    branch = db.branches.find_one({"_id": lead.get("branchId")}) if lead.get("branchId") else None
    owner = db.users.find_one({"_id": lead.get("ownerId")}) if lead.get("ownerId") else None

    # Helper
    def val(v, fallback="—"):
        return str(v).strip() if v and str(v).strip() else fallback

    # ── Build PDF in memory ──────────────────────────────────────────────────
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=1.5*cm, rightMargin=1.5*cm,
        topMargin=1.5*cm, bottomMargin=1.5*cm,
    )

    styles = getSampleStyleSheet()
    brand   = colors.HexColor("#1e40af")   # blue-800
    light   = colors.HexColor("#eff6ff")   # blue-50
    mid     = colors.HexColor("#dbeafe")   # blue-100
    dark    = colors.HexColor("#1e3a8a")   # blue-900
    gray50  = colors.HexColor("#f8fafc")
    gray200 = colors.HexColor("#e2e8f0")
    gray500 = colors.HexColor("#64748b")
    black   = colors.black

    title_style = ParagraphStyle("title", parent=styles["Normal"],
        fontSize=20, textColor=colors.white, fontName="Helvetica-Bold",
        alignment=TA_CENTER, spaceAfter=2)
    sub_style = ParagraphStyle("sub", parent=styles["Normal"],
        fontSize=9, textColor=colors.HexColor("#bfdbfe"),
        alignment=TA_CENTER, spaceAfter=0)
    section_style = ParagraphStyle("section", parent=styles["Normal"],
        fontSize=10, textColor=colors.white, fontName="Helvetica-Bold",
        leftIndent=6, spaceAfter=0)
    label_style = ParagraphStyle("label", parent=styles["Normal"],
        fontSize=8, textColor=gray500, fontName="Helvetica-Bold",
        spaceAfter=1)
    value_style = ParagraphStyle("value", parent=styles["Normal"],
        fontSize=9, textColor=black, spaceAfter=0)

    def section_header(text):
        tbl = Table([[Paragraph(text, section_style)]], colWidths=[doc.width])
        tbl.setStyle(TableStyle([
            ("BACKGROUND", (0,0), (-1,-1), brand),
            ("TOPPADDING",    (0,0), (-1,-1), 5),
            ("BOTTOMPADDING", (0,0), (-1,-1), 5),
            ("LEFTPADDING",   (0,0), (-1,-1), 8),
        ]))
        return tbl

    def two_col_row(pairs):
        """pairs = [(label, value), (label, value)] — 2 per row."""
        col = doc.width / 2 - 0.2*cm
        rows = []
        for i in range(0, len(pairs), 2):
            left  = pairs[i]
            right = pairs[i+1] if i+1 < len(pairs) else ("", "")
            cell_l = [Paragraph(left[0],  label_style), Paragraph(val(left[1]),  value_style)]
            cell_r = [Paragraph(right[0], label_style), Paragraph(val(right[1]), value_style)]
            row_tbl = Table([[cell_l, cell_r]], colWidths=[col, col])
            row_tbl.setStyle(TableStyle([
                ("VALIGN", (0,0), (-1,-1), "TOP"),
                ("LEFTPADDING",   (0,0), (-1,-1), 8),
                ("RIGHTPADDING",  (0,0), (-1,-1), 8),
                ("TOPPADDING",    (0,0), (-1,-1), 6),
                ("BOTTOMPADDING", (0,0), (-1,-1), 6),
                ("BACKGROUND", (0,0), (-1,-1), gray50),
                ("LINEBELOW", (0,0), (-1,-1), 0.4, gray200),
            ]))
            rows.append(row_tbl)
        return rows

    story = []

    # ── Header ──────────────────────────────────────────────────────────────
    header_data = [[
        Paragraph("PANGAEA PATHWAYS", title_style),
        Paragraph(f"Lead Summary Report", sub_style),
        Paragraph(f"Generated: {datetime.now().strftime('%d %b %Y, %I:%M %p')}", sub_style),
    ]]
    header_tbl = Table(header_data, colWidths=[doc.width])
    header_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0,0), (-1,-1), dark),
        ("TOPPADDING",    (0,0), (-1,-1), 14),
        ("BOTTOMPADDING", (0,0), (-1,-1), 14),
        ("ALIGN", (0,0), (-1,-1), "CENTER"),
        ("SPAN", (0,0), (-1,-1)),
    ]))
    # Use a single-column header
    header_rows = [
        [Paragraph("PANGAEA PATHWAYS", title_style)],
        [Paragraph("Lead Summary Report", sub_style)],
        [Paragraph(f"Generated: {datetime.now().strftime('%d %b %Y  •  %I:%M %p')}", sub_style)],
    ]
    header_tbl = Table(header_rows, colWidths=[doc.width])
    header_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0,0), (-1,-1), dark),
        ("TOPPADDING",    (0,0), (-1,0), 14),
        ("BOTTOMPADDING", (0,-1), (-1,-1), 14),
        ("ALIGN", (0,0), (-1,-1), "CENTER"),
    ]))
    story.append(header_tbl)
    story.append(Spacer(1, 0.3*cm))

    # Lead code badge row
    lead_code = val(lead.get("leadCode") or lead.get("leadNo"), "—")
    status    = val(lead.get("leadStatus"), "—")
    badge_data = [[
        Paragraph(f"<b>Lead Code:</b> {lead_code}", styles["Normal"]),
        Paragraph(f"<b>Status:</b> {status}", styles["Normal"]),
        Paragraph(f"<b>Branch:</b> {val(branch.get('name') if branch else None)}", styles["Normal"]),
        Paragraph(f"<b>Assigned To:</b> {val(owner.get('name') if owner else None)}", styles["Normal"]),
    ]]
    badge_tbl = Table(badge_data, colWidths=[doc.width/4]*4)
    badge_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0,0), (-1,-1), mid),
        ("TOPPADDING",    (0,0), (-1,-1), 7),
        ("BOTTOMPADDING", (0,0), (-1,-1), 7),
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
        ("FONTSIZE", (0,0), (-1,-1), 9),
        ("GRID", (0,0), (-1,-1), 0.4, brand),
    ]))
    story.append(badge_tbl)
    story.append(Spacer(1, 0.4*cm))

    # ── 1. Personal Information ──────────────────────────────────────────────
    story.append(section_header("1.  Personal Information"))
    story.append(Spacer(1, 0.1*cm))
    personal_pairs = [
        ("Full Name",         lead.get("fullName")),
        ("First Name",        lead.get("firstName")),
        ("Last Name",         lead.get("lastName")),
        ("Gender",            lead.get("gender")),
        ("Date of Birth",     lead.get("dateOfBirth")),
        ("Place of Birth",    lead.get("placeOfBirth")),
        ("Marital Status",    lead.get("maritalStatus")),
        ("Passport Number",   lead.get("passportNumber")),
        ("Passport Country",  lead.get("countryOfPassport")),
        ("Passport Issue Date",   lead.get("passportIssueDate")),
        ("Passport Expiry Date",  lead.get("passportExpiryDate")),
        ("Passport Issue Place",  lead.get("passportIssuePlace")),
        ("Current Visa Type",     lead.get("currentVisaType")),
        ("Preferred Visa",        lead.get("preferredVisa")),
        ("Visa Expiry Date",      lead.get("visaExpiryDate")),
        ("Visa Rejected",         lead.get("visaRejected")),
        ("Travelled Countries",   lead.get("travelledCountries")),
        ("Target Country (Primary)", lead.get("targetCountryPrimary")),
    ]
    for r in two_col_row(personal_pairs):
        story.append(r)
    story.append(Spacer(1, 0.4*cm))

    # ── 2. Contact Information ───────────────────────────────────────────────
    story.append(section_header("2.  Contact Information"))
    story.append(Spacer(1, 0.1*cm))

    # Phones
    phones = lead.get("phoneNumbers") or []
    phone_text = "  |  ".join(
        f"{p.get('contactCode','')} {p.get('contactNumber','')}".strip()
        for p in phones if p.get("contactNumber")
    ) or val(lead.get("phone"))

    # Emails
    emails = lead.get("emailAddresses") or []
    email_text = "  |  ".join(
        e.get("emailAddress","") for e in emails if e.get("emailAddress")
    ) or val(lead.get("email"))

    # Address
    addrs = lead.get("addresses") or []
    if addrs:
        a = addrs[0]
        addr_text = ", ".join(filter(None, [
            a.get("addressLine1"), a.get("addressLine2"),
            a.get("city"), a.get("state"), a.get("country"), a.get("zipcode")
        ])) or "—"
    else:
        addr_text = ", ".join(filter(None, [
            lead.get("addressLine1"), lead.get("addressLine2"),
            lead.get("city"), lead.get("state"), lead.get("country"), lead.get("zipcode")
        ])) or "—"

    contact_pairs = [
        ("Phone(s)",   phone_text),
        ("Email(s)",   email_text),
        ("Source",     lead.get("source")),
        ("Address",    addr_text),
    ]
    for r in two_col_row(contact_pairs):
        story.append(r)
    story.append(Spacer(1, 0.4*cm))

    # ── 3. Services ─────────────────────────────────────────────────────────
    services = lead.get("services") or []
    if services:
        story.append(section_header("3.  Services"))
        story.append(Spacer(1, 0.1*cm))
        svc_header = [Paragraph(h, ParagraphStyle("sh", fontName="Helvetica-Bold", fontSize=8, textColor=colors.white))
                      for h in ["Service", "Product Line", "Status", "Quality", "Source", "Assigned To"]]
        svc_rows = [svc_header]
        for s in services:
            svc_rows.append([
                Paragraph(val(s.get("customServiceName")), value_style),
                Paragraph(val(s.get("productLine")),       value_style),
                Paragraph(val(s.get("leadStatus")),        value_style),
                Paragraph(val(s.get("leadQuality")),       value_style),
                Paragraph(val(s.get("source")),            value_style),
                Paragraph(val(s.get("assignTo")),          value_style),
            ])
        col_w = [doc.width * w for w in [0.25, 0.14, 0.14, 0.12, 0.14, 0.21]]
        svc_tbl = Table(svc_rows, colWidths=col_w)
        svc_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0,0), (-1,0), brand),
            ("ROWBACKGROUNDS", (0,1), (-1,-1), [gray50, colors.white]),
            ("GRID",       (0,0), (-1,-1), 0.4, gray200),
            ("TOPPADDING",    (0,0), (-1,-1), 5),
            ("BOTTOMPADDING", (0,0), (-1,-1), 5),
            ("LEFTPADDING",   (0,0), (-1,-1), 6),
            ("FONTSIZE", (0,0), (-1,-1), 8),
            ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
        ]))
        story.append(svc_tbl)
        story.append(Spacer(1, 0.4*cm))

    # ── 4. Secondary Applicants ──────────────────────────────────────────────
    secondary = lead.get("secondaryApplicants") or []
    if secondary:
        story.append(section_header("4.  Secondary Applicants"))
        story.append(Spacer(1, 0.1*cm))
        for idx, sa in enumerate(secondary, 1):
            sa_pairs = [
                (f"#{idx} Full Name",  f"{sa.get('firstName','')} {sa.get('lastName','')}".strip()),
                ("Relationship",       sa.get("relationship")),
                ("Date of Birth",      sa.get("dateOfBirth")),
                ("Passport",           sa.get("passportNumber")),
                ("Phone",              f"{sa.get('contactCode','')} {sa.get('contactNumber','')}".strip()),
                ("Email",              sa.get("email")),
            ]
            for r in two_col_row(sa_pairs):
                story.append(r)
        story.append(Spacer(1, 0.4*cm))

    # ── 5. Lead Meta ─────────────────────────────────────────────────────────
    story.append(section_header("5.  Lead Information"))
    story.append(Spacer(1, 0.1*cm))
    created_at = lead.get("createdAt")
    created_str = created_at.strftime("%d %b %Y, %I:%M %p") if hasattr(created_at, "strftime") else val(created_at)
    meta_pairs = [
        ("Lead Code",    lead.get("leadCode") or lead.get("leadNo")),
        ("Status",       lead.get("leadStatus")),
        ("Product Line", lead.get("productLine")),
        ("Source",       lead.get("source")),
        ("Branch",       branch.get("name") if branch else None),
        ("Assigned To",  owner.get("name") if owner else None),
        ("Created At",   created_str),
        ("Tags",         ", ".join(lead.get("tags") or []) or None),
    ]
    for r in two_col_row(meta_pairs):
        story.append(r)

    # Notes
    if lead.get("notes"):
        story.append(Spacer(1, 0.4*cm))
        story.append(section_header("6.  Notes"))
        story.append(Spacer(1, 0.1*cm))
        note_tbl = Table([[Paragraph(escape(lead["notes"]), value_style)]], colWidths=[doc.width])
        note_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0,0), (-1,-1), gray50),
            ("TOPPADDING",    (0,0), (-1,-1), 8),
            ("BOTTOMPADDING", (0,0), (-1,-1), 8),
            ("LEFTPADDING",   (0,0), (-1,-1), 10),
            ("LINEBELOW", (0,0), (-1,-1), 0.4, gray200),
        ]))
        story.append(note_tbl)

    # ── Footer ───────────────────────────────────────────────────────────────
    story.append(Spacer(1, 0.5*cm))
    story.append(HRFlowable(width="100%", thickness=0.5, color=gray200))
    story.append(Paragraph(
        f"<font color='#94a3b8' size='7'>Confidential — Pangaea Pathways CRM  •  {datetime.now().strftime('%d %b %Y')}</font>",
        ParagraphStyle("footer", alignment=TA_CENTER, spaceAfter=0)
    ))

    doc.build(story)
    buf.seek(0)
    filename = f"Lead-{lead.get('leadCode') or lead_id}-Summary.pdf"
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ─── Update Lead ──────────────────────────────────────────────────────────────

def _admission_service_context(lead_id: str, service_index: int, current_user):
    try:
        lead_oid = ObjectId(lead_id)
    except Exception:
        raise HTTPException(status_code=404, detail="Lead not found")

    lead = db.leads.find_one({"$and": [{"_id": lead_oid}, get_lead_scope_query(current_user)]})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    services = list(lead.get("services") or [])
    if service_index == -1:
        has_nested_admission = any(
            isinstance(service, dict)
            and (str(service.get("serviceType") or "").strip().casefold() == "admission" or service.get("admissionCourse"))
            for service in services
        )
        is_legacy_admission = (
            str(lead.get("serviceType") or "").strip().casefold() == "admission"
            or lead.get("admissionCourse")
            or isinstance(lead.get("admissionDetails"), dict)
        )
        if has_nested_admission or not is_legacy_admission or lead.get("admissionDeletedAt"):
            raise HTTPException(status_code=404, detail="Admission service not found")
        source = lead.get("admissionDetails") if isinstance(lead.get("admissionDetails"), dict) else lead
        return lead, services, dict(source), True

    if service_index < 0 or service_index >= len(services):
        raise HTTPException(status_code=404, detail="Admission service not found")
    if not isinstance(services[service_index], dict):
        raise HTTPException(status_code=404, detail="Admission service not found")
    services[service_index] = dict(services[service_index])
    service = services[service_index]
    if str(service.get("serviceType") or "").strip().casefold() != "admission" and not service.get("admissionCourse"):
        raise HTTPException(status_code=404, detail="Admission service not found")
    return lead, services, service, False


@router.patch("/{lead_id}/admission-services/{service_index}")
def update_admission_service(
    lead_id: str,
    service_index: int,
    updates: AdmissionServiceUpdate,
    current_user=Depends(get_current_user),
):
    lead, services, service, is_legacy = _admission_service_context(lead_id, service_index, current_user)
    current_course = str(service.get("admissionSubCourse") or service.get("courseName") or service.get("admissionCourse") or service.get("productLine") or "").strip()
    if current_course.casefold() != updates.expectedCourse.strip().casefold():
        raise HTTPException(status_code=409, detail="This admission record changed. Refresh and try again.")

    fields = updates.model_dump(exclude_unset=True)
    course = str(fields.get("courseName") or current_course).strip()
    if not course:
        raise HTTPException(status_code=400, detail="Course name is required")
    if any(
        index != service_index
        and isinstance(other, dict)
        and (str(other.get("serviceType") or "").strip().casefold() == "admission" or other.get("admissionCourse"))
        and str(other.get("admissionSubCourse") or other.get("courseName") or other.get("admissionCourse") or other.get("productLine") or "").strip().casefold() == course.casefold()
        for index, other in enumerate(services)
    ):
        raise HTTPException(status_code=409, detail="This course already exists as an admission for this student.")

    if service.get("admissionSubCourse"):
        service.update({
            "serviceType": "Admission",
            "admissionSubCourse": course,
            "courseName": course,
            "productLine": course,
        })
    else:
        service.update({
            "serviceType": "Admission",
            "admissionCourse": course,
            "courseName": course,
            "productLine": course,
        })
    service_fields = (
        "admissionStatus", "admissionServiceType", "admissionServiceOther", "collegeName", "qualification", "intakeDate", "campus",
        "tuitionFees", "materialFees", "courseDurationMonths", "scholarship", "discount",
        "flyVisaNetFees", "collegeNetFees",
    )
    lead_fields = ("fullName", "phone", "email", "dateOfBirth", "currentVisaType", "currentVisaDetails", "visaExpiryDate")
    lead_updates = {key: fields[key] for key in lead_fields if key in fields}
    for key in service_fields:
        if key in fields:
            service[key] = fields[key]
    if "courseDurationMonths" in fields:
        service["durationMonths"] = fields["courseDurationMonths"]

    now = datetime.now(timezone.utc)
    update_fields = {"services": services, **lead_updates, "updatedAt": now}
    if is_legacy:
        for key in ("serviceType", "admissionCourse", "admissionSubCourse", "courseName", "productLine", "admissionCountry", "admissionCreatedAt", *service_fields):
            if key in service:
                update_fields[key] = service[key]
        update_fields.update({"serviceType": "Admission", "courseName": course, "productLine": course, "admissionDeletedAt": None})
        if service.get("admissionSubCourse"):
            update_fields["admissionSubCourse"] = course
        else:
            update_fields["admissionCourse"] = course
        if isinstance(lead.get("admissionDetails"), dict):
            update_fields["admissionDetails"] = service
    db.leads.update_one({"_id": lead["_id"]}, {"$set": update_fields})
    db.activities.insert_one({
        "leadId": lead["_id"],
        "userId": ObjectId(current_user["_id"]),
        "type": "SYSTEM",
        "body": f"Updated admission details for {course}.",
        "createdAt": now,
    })
    return {"message": "Admission updated successfully"}


@router.delete("/{lead_id}/admission-services/{service_index}")
def delete_admission_service(
    lead_id: str,
    service_index: int,
    expected_course: str = "",
    current_user=Depends(get_current_user),
):
    lead, services, service, is_legacy = _admission_service_context(lead_id, service_index, current_user)
    current_course = str(service.get("admissionSubCourse") or service.get("courseName") or service.get("admissionCourse") or service.get("productLine") or "").strip()
    if expected_course.strip() and current_course.casefold() != expected_course.strip().casefold():
        raise HTTPException(status_code=409, detail="This admission record changed. Refresh and try again.")

    now = datetime.now(timezone.utc)
    update_fields = {"updatedAt": now}
    if is_legacy:
        update_fields["admissionDeletedAt"] = now
        if isinstance(lead.get("admissionDetails"), dict):
            details = dict(lead["admissionDetails"])
            details["admissionDeletedAt"] = now
            update_fields["admissionDetails"] = details
    else:
        services.pop(service_index)
        update_fields["services"] = services
    db.leads.update_one({"_id": lead["_id"]}, {"$set": update_fields})
    db.activities.insert_one({
        "leadId": lead["_id"],
        "userId": ObjectId(current_user["_id"]),
        "type": "SYSTEM",
        "body": f"Removed admission service for {current_course or 'course'}.",
        "createdAt": now,
    })
    return {"message": "Admission removed successfully"}


def _save_admission_payment_list(lead, services, service_index, service, is_legacy):
    now = datetime.now(timezone.utc)
    if is_legacy:
        field = "admissionDetails" if isinstance(lead.get("admissionDetails"), dict) else "admissionPayments"
        value = service if field == "admissionDetails" else service.get("admissionPayments", [])
        db.leads.update_one({"_id": lead["_id"]}, {"$set": {field: value, "updatedAt": now}})
    else:
        services[service_index] = service
        db.leads.update_one({"_id": lead["_id"]}, {"$set": {"services": services, "updatedAt": now}})


def _validate_admission_payment(payment):
    if not math.isfinite(payment.amount) or payment.amount <= 0:
        raise HTTPException(status_code=400, detail="Payment amount must be greater than zero.")
    if not payment.paymentDate.strip():
        raise HTTPException(status_code=400, detail="Payment date is required.")
    try:
        datetime.fromisoformat(payment.paymentDate.strip())
    except ValueError:
        raise HTTPException(status_code=400, detail="Enter a valid payment date.")


@router.get("/{lead_id}/admission-services/{service_index}/payments")
def get_admission_payments(lead_id: str, service_index: int, current_user=Depends(get_current_user)):
    _, _, service, _ = _admission_service_context(lead_id, service_index, current_user)
    return service.get("admissionPayments") or []


@router.post("/{lead_id}/admission-services/{service_index}/payments")
def create_admission_payment(
    lead_id: str,
    service_index: int,
    payment: AdmissionPaymentCreate,
    current_user=Depends(get_current_user),
):
    lead, services, service, is_legacy = _admission_service_context(lead_id, service_index, current_user)
    _validate_admission_payment(payment)
    payment_data = payment.model_dump()
    payment_data.update({
        "id": str(ObjectId()),
        "paymentDate": payment.paymentDate.strip(),
        "paidBy": (payment.paidBy or current_user.get("name") or "").strip(),
        "notes": (payment.notes or "").strip(),
        "createdAt": datetime.now(timezone.utc),
        "createdBy": str(current_user["_id"]),
    })
    payments = list(service.get("admissionPayments") or [])
    payments.append(payment_data)
    service["admissionPayments"] = payments
    _save_admission_payment_list(lead, services, service_index, service, is_legacy)
    db.activities.insert_one({
        "leadId": lead["_id"], "userId": ObjectId(current_user["_id"]), "type": "SYSTEM",
        "body": f"Recorded {payment.feeGroup} admission payment of {payment.amount:.2f} for {payment.paymentType}.",
        "createdAt": datetime.now(timezone.utc),
    })
    return {"message": "Payment recorded", "payment": payment_data}


@router.patch("/{lead_id}/admission-services/{service_index}/payments/{payment_id}")
def update_admission_payment(
    lead_id: str,
    service_index: int,
    payment_id: str,
    payment: AdmissionPaymentCreate,
    current_user=Depends(get_current_user),
):
    lead, services, service, is_legacy = _admission_service_context(lead_id, service_index, current_user)
    _validate_admission_payment(payment)
    payments = list(service.get("admissionPayments") or [])
    index = next((index for index, item in enumerate(payments) if str(item.get("id") or item.get("_id") or "") == payment_id), None)
    if index is None:
        raise HTTPException(status_code=404, detail="Payment not found")
    updated = {**payments[index], **payment.model_dump(), "paymentDate": payment.paymentDate.strip(),
               "paidBy": (payment.paidBy or "").strip(), "notes": (payment.notes or "").strip()}
    payments[index] = updated
    service["admissionPayments"] = payments
    _save_admission_payment_list(lead, services, service_index, service, is_legacy)
    db.activities.insert_one({
        "leadId": lead["_id"], "userId": ObjectId(current_user["_id"]), "type": "SYSTEM",
        "body": f"Updated {payment.feeGroup} admission payment of {payment.amount:.2f}.",
        "createdAt": datetime.now(timezone.utc),
    })
    return {"message": "Payment updated", "payment": updated}


@router.delete("/{lead_id}/admission-services/{service_index}/payments/{payment_id}")
def delete_admission_payment(lead_id: str, service_index: int, payment_id: str, current_user=Depends(get_current_user)):
    lead, services, service, is_legacy = _admission_service_context(lead_id, service_index, current_user)
    payments = list(service.get("admissionPayments") or [])
    existing = next((item for item in payments if str(item.get("id") or item.get("_id") or "") == payment_id), None)
    if existing is None:
        raise HTTPException(status_code=404, detail="Payment not found")
    service["admissionPayments"] = [item for item in payments if str(item.get("id") or item.get("_id") or "") != payment_id]
    _save_admission_payment_list(lead, services, service_index, service, is_legacy)
    db.activities.insert_one({
        "leadId": lead["_id"], "userId": ObjectId(current_user["_id"]), "type": "SYSTEM",
        "body": f"Removed {existing.get('feeGroup') or 'admission'} payment of {float(existing.get('amount') or 0):.2f}.",
        "createdAt": datetime.now(timezone.utc),
    })
    return {"message": "Payment removed"}

@router.patch("/{lead_id}")
def update_lead(
    lead_id: str,
    updates: LeadUpdate,
    current_user=Depends(get_current_user)
):
    """
    CEO: can edit any lead.
    Director: can only edit leads within their country's branches.
    Branch Admin: can only edit leads within their own branch.
    """
    lead = db.leads.find_one({"_id": ObjectId(lead_id)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    # Directors can only edit leads in their branch
    if current_user["role"] == "DIRECTOR":
        branch_id = current_user.get("branchId")
        if branch_id:
            if str(lead.get("branchId")) != str(branch_id):
                raise HTTPException(status_code=403, detail="Cannot edit leads outside your branch")
        else:
            branch = db.branches.find_one({"_id": lead.get("branchId")})
            if not branch or branch.get("country") != current_user.get("country"):
                raise HTTPException(status_code=403, detail="Cannot edit leads outside your country")

    # Branch Admins/Admins can only edit leads in their own branch
    if current_user["role"] in ("BRANCH_ADMIN", "ADMIN"):
        if str(lead.get("branchId")) != str(current_user.get("branchId")):
            raise HTTPException(status_code=403, detail="Branch Admins can only edit leads in their own branch")

    update_dict = updates.model_dump(exclude_unset=True)
    _sync_flat_properties(update_dict)
    if "services" in update_dict:
        previous_services = lead.get("services") or []
        for index, service in enumerate(update_dict["services"] or []):
            previous_service = previous_services[index] if index < len(previous_services) else None
            if (
                isinstance(service, dict)
                and isinstance(previous_service, dict)
                and "clientInfo" not in service
                and isinstance(previous_service.get("clientInfo"), dict)
            ):
                service["clientInfo"] = previous_service["clientInfo"]
    if "skillsAssessmentBody" in update_dict:
        # Keep legacy flat aliases in sync with the selected primary service.
        # Otherwise an old ACS value can keep qualifying the lead for the
        # Skills Assessment list after the service was changed to TRA.
        assessment_body = update_dict.get("skillsAssessmentBody") or ""
        update_dict["assessmentBody"] = assessment_body
        update_dict["mainAssessment"] = assessment_body
    if not update_dict:
        return {"message": "No updates provided"}

    if "traProgress" in update_dict and is_tra_lead(lead):
        previous_progress = _normalize_tra_progress_schema(lead.get("traProgress") or {})
        requested_progress = _normalize_tra_progress_schema(update_dict.get("traProgress") or {})
        previous_stage = _current_tra_stage(previous_progress)
        stage_order = list(TRA_STAGE_FACTORS)
        current_stage_index = stage_order.index(previous_stage) if previous_stage else len(stage_order)
        previous_stages = previous_progress.get("stages") or {}
        requested_stages = requested_progress.get("stages") or {}
        for stage_index, stage_code in enumerate(stage_order):
            old_stage = _normalized_tra_stage(previous_progress, stage_code)
            new_stage = _normalized_tra_stage({"stages": requested_stages}, stage_code) if stage_code in requested_stages else old_stage
            if stage_index > current_stage_index and new_stage != old_stage:
                raise HTTPException(status_code=400, detail=f"Complete {previous_stage} before changing {stage_code}.")
        merged_progress = {**previous_progress, **requested_progress, "stages": {**previous_stages, **requested_stages}}
        next_stage = _current_tra_stage(merged_progress)
        requested_progress["currentStage"] = next_stage or previous_stage or update_dict.get("traProgress", {}).get("currentStage")
        update_dict["traProgress"] = requested_progress

    if "branchId" in update_dict and update_dict["branchId"]:
        update_dict["branchId"] = ObjectId(update_dict["branchId"])
    if "ownerId" in update_dict and update_dict["ownerId"]:
        update_dict["ownerId"] = ObjectId(update_dict["ownerId"])

    update_dict["updatedAt"] = datetime.now(timezone.utc)

    result = db.leads.update_one({"_id": ObjectId(lead_id)}, {"$set": update_dict})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Lead not found")

    if "skillAssessmentProgress" in update_dict:
        assessment_sources = [lead, *(lead.get("services") or [])]
        has_non_tra_assessment = any(
            isinstance(source, dict)
            and (body := source.get("skillsAssessmentBody") or source.get("assessmentBody") or source.get("mainAssessment"))
            and not is_tra_assessment_body(body)
            for source in assessment_sources
        )
        if has_non_tra_assessment:
            db.activities.insert_one({
                "leadId": ObjectId(lead_id),
                "userId": ObjectId(str(current_user["_id"])),
                "type": "SKILL_ASSESSMENT",
                "body": f"Skill Assessment progress updated for {lead.get('fullName') or 'client'}.",
                "createdAt": datetime.now(timezone.utc),
            })

    if is_tra_lead({**lead, **update_dict}) and any(field != "skillAssessmentProgress" for field in update_dict if field != "updatedAt"):
        name = (update_dict.get("fullName") or lead.get("fullName") or "TRA client").strip()
        changed_fields = [key for key in update_dict if key not in {"updatedAt", "skillAssessmentProgress"}]
        if changed_fields:
            if "traProgress" in changed_fields:
                message = f"TRA progress updated: {name}"
            else:
                message = f"TRA client updated: {name}"
            log_tra_activity(lead_id, current_user["_id"], message, "TRA_CLIENT_UPDATE")

    from utils.student_pipeline import ensure_student_case
    ensure_student_case(db, {**lead, **update_dict}, current_user["_id"])
    return {"message": "Lead updated successfully"}


SERVICE_CLIENT_INFO_FIELDS = {
    "fullName", "firstName", "lastName", "gender", "dateOfBirth", "visaExpiryDate",
    "maritalStatus", "passportNumber", "countryOfPassport", "passportIssueDate",
    "passportExpiryDate", "passportIssuePlace", "placeOfBirth", "preferredVisa",
    "currentVisaType", "travelledCountries", "visaRejected", "visaRejectedCountries",
    "phone", "email", "contactType", "contactCode", "emailType", "addressType",
    "addressLine1", "addressLine2", "country", "state", "city", "zipcode",
    "phoneNumbers", "emailAddresses", "addresses", "facebookLink", "twitterLink",
    "instagramLink", "youtubeLink", "linkedinLink", "secondaryApplicants",
    "secondaryRelationship", "secondaryFirstName", "secondaryLastName", "secondaryDob",
    "secondaryPassport", "secondaryContactCode", "secondaryContactNumber", "secondaryEmail",
    "secondaryAddress",
}


def _get_editable_client_info_lead(lead_id: str, _current_user: dict):
    if not ObjectId.is_valid(lead_id):
        raise HTTPException(status_code=400, detail="Invalid lead ID")

    lead_object_id = ObjectId(lead_id)
    lead = db.leads.find_one({"_id": lead_object_id})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    # Module edit permission is checked by request middleware. Client Info edits
    # can apply across branches so authorized editors and the CEO are not
    # blocked by the lead's branch assignment.
    return lead, lead_object_id


def _client_info_updates(payload: dict):
    updates = {key: value for key, value in payload.items() if key in SERVICE_CLIENT_INFO_FIELDS}
    if not updates:
        raise HTTPException(status_code=400, detail="No client information fields provided")
    return updates


def _update_lead_client_info(lead_id: str, payload: dict, current_user: dict):
    _, lead_object_id = _get_editable_client_info_lead(lead_id, current_user)
    updates = _client_info_updates(payload)
    updates["updatedAt"] = datetime.now(timezone.utc)
    db.leads.update_one({"_id": lead_object_id}, {"$set": updates})
    return {"message": "Lead client information updated successfully"}


def _update_service_client_info(lead_id: str, service_index: int, payload: dict, current_user: dict):
    lead, lead_object_id = _get_editable_client_info_lead(lead_id, current_user)
    services = lead.get("services") if isinstance(lead.get("services"), list) else []
    if service_index < 0 or service_index >= len(services):
        raise HTTPException(status_code=404, detail="Service not found")

    updates = _client_info_updates(payload)
    service = services[service_index]
    if isinstance(service, str):
        service = {"serviceType": service}
        services[service_index] = service
    if not isinstance(service, dict):
        raise HTTPException(status_code=404, detail="Service not found")
    existing_profile = service.get("clientInfo")
    profile = {**(existing_profile if isinstance(existing_profile, dict) else {}), **updates}
    service["clientInfo"] = profile
    db.leads.update_one(
        {"_id": lead_object_id},
        {"$set": {
            "services": services,
            "updatedAt": datetime.now(timezone.utc),
        }},
    )
    return {"message": "Service client information updated successfully"}


@router.patch("/{lead_id}/client-info")
def update_lead_client_info(lead_id: str, payload: dict, current_user=Depends(get_current_user)):
    return _update_lead_client_info(lead_id, payload, current_user)


@router.patch("/{lead_id}/services/{service_index}/client-info", include_in_schema=False)
def update_legacy_service_client_info(
    lead_id: str,
    service_index: int,
    payload: dict,
    current_user=Depends(get_current_user),
):
    return _update_service_client_info(lead_id, service_index, payload, current_user)


# ─── Remove TRA service without deleting the client lead ──────────────────────

@router.patch("/{lead_id}/services/{service_index}/tra-progress")
def update_service_tra_progress(lead_id: str, service_index: int, payload: dict, current_user=Depends(get_current_user)):
    if not ObjectId.is_valid(lead_id):
        raise HTTPException(status_code=400, detail="Invalid lead ID")
    lead = db.leads.find_one({"_id": ObjectId(lead_id)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    if current_user["role"] == "DIRECTOR":
        branch_id = current_user.get("branchId")
        if branch_id:
            if str(lead.get("branchId")) != str(branch_id):
                raise HTTPException(status_code=403, detail="Cannot edit leads outside your branch")
        else:
            branch = db.branches.find_one({"_id": lead.get("branchId")})
            if not branch or branch.get("country") != current_user.get("country"):
                raise HTTPException(status_code=403, detail="Cannot edit leads outside your country")
    if current_user["role"] in ("BRANCH_ADMIN", "ADMIN") and str(lead.get("branchId")) != str(current_user.get("branchId")):
        raise HTTPException(status_code=403, detail="Branch Admins can only edit leads in their own branch")

    services = list(lead.get("services") or [])
    if service_index < 0 or service_index >= len(services) or not isinstance(services[service_index], dict):
        raise HTTPException(status_code=404, detail="Service not found")
    service = services[service_index]
    if not is_tra_lead(service):
        raise HTTPException(status_code=400, detail="This service is not a TRA assessment service")
    if not isinstance(payload.get("traProgress"), dict):
        raise HTTPException(status_code=400, detail="TRA progress is required")

    previous_progress = _normalize_tra_progress_schema(
        service.get("traProgress") or (lead.get("traProgress") if service_index == 0 else {}) or {}
    )
    requested_progress = _normalize_tra_progress_schema(payload["traProgress"])
    previous_stage = _current_tra_stage(previous_progress)
    stage_order = list(TRA_STAGE_FACTORS)
    current_stage_index = stage_order.index(previous_stage) if previous_stage else len(stage_order)
    previous_stages = previous_progress.get("stages") or {}
    requested_stages = requested_progress.get("stages") or {}
    for stage_index, stage_code in enumerate(stage_order):
        old_stage = _normalized_tra_stage(previous_progress, stage_code)
        new_stage = _normalized_tra_stage({"stages": requested_stages}, stage_code) if stage_code in requested_stages else old_stage
        if stage_index > current_stage_index and new_stage != old_stage:
            raise HTTPException(status_code=400, detail=f"Complete {previous_stage} before changing {stage_code}.")
    merged_progress = {**previous_progress, **requested_progress, "stages": {**previous_stages, **requested_stages}}
    requested_progress["currentStage"] = _current_tra_stage(merged_progress) or previous_stage or requested_progress.get("currentStage")

    services[service_index] = {**service, "traProgress": requested_progress}
    update_fields = {"services": services, "updatedAt": datetime.now(timezone.utc)}
    if service_index == 0:
        update_fields["traProgress"] = requested_progress
    db.leads.update_one({"_id": lead["_id"]}, {"$set": update_fields})
    log_tra_activity(lead_id, current_user["_id"], f"TRA progress updated for {lead.get('fullName') or 'client'}.", "TRA_CLIENT_UPDATE", service_index)
    return {"message": "TRA service progress updated successfully", "traProgress": requested_progress}


def _assessment_body_from_row(service):
    if isinstance(service, str):
        return service
    if not isinstance(service, dict):
        return ""
    return service.get("skillsAssessmentBody") or service.get("assessmentBody") or service.get("mainAssessment") or ""


def _assessment_service_type_from_row(service):
    if not isinstance(service, dict):
        return ""
    return re.sub(r"[^a-z]", "", str(service.get("serviceType") or service.get("preferredVisa") or "").casefold())


def _is_skill_assessment_type(service_type):
    return "skillassessment" in service_type or "skillsassessment" in service_type


def _is_tra_service_row(service):
    service_type = _assessment_service_type_from_row(service)
    body = _assessment_body_from_row(service)
    if service_type and (service_type.startswith("tra") or _is_skill_assessment_type(service_type)):
        return is_tra_assessment_body(body) if body else service_type.startswith("tra")
    return is_tra_assessment_body(body) if not service_type else False


def _is_skill_assessment_service_row(service):
    if isinstance(service, str):
        return False
    body = _assessment_body_from_row(service)
    service_type = _assessment_service_type_from_row(service)
    if service_type and (service_type.startswith("tra") or _is_skill_assessment_type(service_type)):
        if body:
            return not is_tra_assessment_body(body)
        return _is_skill_assessment_type(service_type)
    if service_type:
        return False
    return bool(body and not is_tra_assessment_body(body))


def _remove_assessment_services(lead_id, current_user, is_target_service, service_label, clear_tra_data=False):
    if current_user.get("role") != "CEO" and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail=f"Only the CEO can remove a {service_label} service")
    try:
        lead_oid = ObjectId(lead_id)
    except Exception:
        raise HTTPException(status_code=404, detail="Lead not found")

    lead = db.leads.find_one({"$and": [{"_id": lead_oid}, get_lead_scope_query(current_user)]})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    services = list(lead.get("services") or [])
    remaining_services = [service for service in services if not is_target_service(service)]
    removed_services = len(services) - len(remaining_services)
    root_service_is_target = is_target_service(lead)
    tra_fields = (
        "skillsAssessmentBody", "assessmentBody", "mainAssessment", "traId", "traPassword",
        "traSecurityQuestion", "traSecurityAnswer", "traSecurityQA", "traProgress", "traDetails",
        "username", "password", "securityQuestion", "securityAnswer",
    )
    if not removed_services and not root_service_is_target:
        raise HTTPException(status_code=404, detail=f"{service_label} service not found")

    now = datetime.now(timezone.utc)
    updates = {"updatedAt": now}
    if clear_tra_data:
        updates.update({field: None for field in tra_fields})
        updates.update({"traSecurityQA": [], "traProgress": {}, "traDetails": {}})
    if service_label == "Skill Assessment":
        updates["skillAssessmentProgress"] = {}
    if isinstance(lead.get("services"), list):
        updates["services"] = remaining_services

    if root_service_is_target:
        primary_service = next((service for service in remaining_services if isinstance(service, (dict, str))), None)
        root_service_fields = ("serviceType", "preferredVisa", "visaType", "productLine", "serviceName", "customServiceName")
        if primary_service:
            if isinstance(primary_service, dict):
                body = _assessment_body_from_row(primary_service)
                updates.update({
                    "serviceType": primary_service.get("serviceType") or primary_service.get("preferredVisa") or "",
                    "preferredVisa": primary_service.get("preferredVisa") or primary_service.get("serviceType") or "",
                    "visaType": primary_service.get("visaType") or primary_service.get("serviceType") or "",
                    "productLine": primary_service.get("productLine") or "",
                    "serviceName": primary_service.get("serviceName") or primary_service.get("customServiceName") or "",
                    "customServiceName": primary_service.get("customServiceName") or "",
                    "skillsAssessmentBody": body,
                })
                for field in ("leadStatus", "leadQuality", "source"):
                    if field in primary_service:
                        updates[field] = primary_service[field]
                assigned_to = primary_service.get("assignTo")
                if assigned_to and ObjectId.is_valid(str(assigned_to)):
                    updates["ownerId"] = ObjectId(str(assigned_to))
            else:
                updates.update({
                    "serviceType": primary_service,
                    "preferredVisa": primary_service,
                    "visaType": primary_service,
                    "productLine": "",
                    "serviceName": "",
                    "customServiceName": "",
                    "skillsAssessmentBody": "",
                })
        else:
            updates.update({field: "" for field in root_service_fields})
            updates["skillsAssessmentBody"] = ""

    db.leads.update_one({"_id": lead_oid}, {"$set": updates})
    db.activities.insert_one({
        "leadId": lead_oid,
        "userId": ObjectId(str(current_user["_id"])),
        "type": "SYSTEM",
        "body": f"Removed {service_label} service for {lead.get('fullName') or 'client'}; the lead was kept.",
        "createdAt": now,
    })
    return {"message": f"{service_label} service removed; the client lead was kept.", "removedServices": removed_services}


@router.delete("/{lead_id}/services/tra")
def remove_tra_service(lead_id: str, current_user=Depends(get_current_user)):
    return _remove_assessment_services(lead_id, current_user, _is_tra_service_row, "TRA", clear_tra_data=True)


@router.delete("/{lead_id}/services/skill-assessment")
def remove_skill_assessment_service(lead_id: str, current_user=Depends(get_current_user)):
    return _remove_assessment_services(lead_id, current_user, _is_skill_assessment_service_row, "Skill Assessment")


@router.delete("/{lead_id}")
def delete_lead(lead_id: str, current_user=Depends(get_current_user)):
    """Only CEO can delete leads."""
    if current_user["role"] != "CEO" and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Only CEO can delete leads")

    try:
        lead = db.leads.find_one({"_id": ObjectId(lead_id)})
    except Exception:
        lead = None
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    code = lead.get("leadCode") or f"LEAD-{str(lead.get('leadNo') or 1).zfill(4)}"
    archive_record("leads", lead, "Leads", "Lead", current_user, f"{lead.get('fullName') or 'Unnamed client'} · {code}")
    return {"message": "Lead moved to Trash"}


# ─── Transfer Leads ───────────────────────────────────────────────────────────

def _ensure_transfer_branch_access(current_user, branch):
    if current_user.get("role") in ("CEO", "MASTER_ADMIN"):
        return

    assigned_branch_ids = current_user.get("assignedBranchIds") or []
    if not isinstance(assigned_branch_ids, (list, tuple, set)):
        assigned_branch_ids = []
    if current_user.get("branchId"):
        assigned_branch_ids = [*assigned_branch_ids, current_user["branchId"]]
    assigned_branch_ids = {str(value) for value in assigned_branch_ids if value}
    if assigned_branch_ids:
        if str(branch.get("_id") or "") not in assigned_branch_ids:
            raise HTTPException(status_code=403, detail="You can only transfer leads to your assigned branches")
        return

    user_country = str(current_user.get("country") or "").strip().casefold()
    branch_country = str(branch.get("country") or "").strip().casefold()
    if not user_country or user_country != branch_country:
        raise HTTPException(status_code=403, detail="You can only transfer leads within your assigned country")


@router.post("/transfer")
def transfer_leads(req: LeadTransferRequest, current_user=Depends(get_current_user)):
    """Admin tool to bulk transfer leads between users."""
    if current_user["role"] not in ("CEO", "DIRECTOR") and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Only CEO or Director can transfer leads")

    # Validate destination and its branch scope.
    try:
        source_user_id = ObjectId(req.sourceUserId)
        destination_user_id = ObjectId(req.destinationUserId)
        destination_branch_id = ObjectId(req.destinationBranchId)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user or branch ID")

    destination_user = db.users.find_one({"_id": destination_user_id, "isActive": {"$ne": False}})
    if not destination_user:
        raise HTTPException(status_code=404, detail="Destination user not found")
    destination_branch = db.branches.find_one({"_id": destination_branch_id, "isDeleted": {"$ne": True}})
    if not destination_branch:
        raise HTTPException(status_code=404, detail="Destination branch not found")
    _ensure_transfer_branch_access(current_user, destination_branch)

    destination_user_branch_ids = destination_user.get("branchIds") or ([destination_user.get("branchId")] if destination_user.get("branchId") else [])
    if destination_user_branch_ids and str(destination_branch_id) not in {str(branch_id) for branch_id in destination_user_branch_ids}:
        raise HTTPException(status_code=400, detail="Destination user is not assigned to the selected branch")

    # Build query
    query = {"ownerId": source_user_id}

    if current_user["role"] == "DIRECTOR":
        branch_id = current_user.get("branchId")
        if branch_id:
            query["branchId"] = branch_id
        else:
            country = current_user.get("country")
            country_branches = list(db.branches.find({"country": country}, {"_id": 1}))
            branch_ids = [b["_id"] for b in country_branches]
            query["branchId"] = {"$in": branch_ids}

    lead_scope = get_lead_scope_query(current_user)
    if lead_scope:
        query = {"$and": [query, lead_scope]}

    # If limit is specified, fetch IDs first
    if req.limit and req.limit > 0:
        leads = list(db.leads.find(query).limit(req.limit))
        lead_ids = [lead["_id"] for lead in leads]
        if not lead_ids:
            return {"message": "No leads found to transfer", "transferred_count": 0}
        filter_query = {"_id": {"$in": lead_ids}}
    else:
        filter_query = query

    source_leads = list(db.leads.find(filter_query, {
        "_id": 1, "ownerId": 1, "branchId": 1,
        "sharedUserIds": 1, "sharedBranchIds": 1,
    }))
    if not source_leads:
        return {"message": "No leads found to transfer", "transferred_count": 0}

    transferred_count = 0
    for source_lead in source_leads:
        lead_filter = {
            "_id": source_lead["_id"],
            "ownerId": source_lead.get("ownerId"),
            "branchId": source_lead.get("branchId"),
        }
        result = db.leads.update_one(
            lead_filter,
            transfer_update(destination_user_id, destination_branch_id, current_user["_id"], source_lead),
        )
        transferred_count += result.modified_count

    # Log audit
    db.activities.insert_one({
        "action": "LEAD_TRANSFER",
        "performedBy": current_user["_id"],
        "sourceUserId": source_user_id,
        "destinationUserId": destination_user_id,
        "destinationBranchId": destination_branch_id,
        "transferReason": req.transferReason,
        "count": transferred_count,
        "timestamp": datetime.now(timezone.utc)
    })

    return {"message": "Leads transferred successfully", "transferred_count": transferred_count}


@router.post("/{lead_id}/transfer")
def transfer_single_lead(
    lead_id: str,
    req: SingleLeadTransferRequest,
    current_user=Depends(get_current_user),
):
    """Transfer one lead directly from its row in the leads list."""
    if current_user["role"] not in ("CEO", "DIRECTOR") and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Only CEO or Director can transfer leads")

    try:
        lead_oid = ObjectId(lead_id)
        destination_user_id = ObjectId(req.destinationUserId)
        destination_branch_id = ObjectId(req.destinationBranchId)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid lead, user, or branch ID")

    lead_filter = {"_id": lead_oid}
    lead_scope = get_lead_scope_query(current_user)
    if lead_scope:
        lead_filter = {"$and": [lead_filter, lead_scope]}
    lead = db.leads.find_one(lead_filter)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    destination_user = db.users.find_one({"_id": destination_user_id, "isActive": {"$ne": False}})
    destination_branch = db.branches.find_one({"_id": destination_branch_id, "isDeleted": {"$ne": True}})
    if not destination_user:
        raise HTTPException(status_code=404, detail="Active destination user not found")
    if not destination_branch:
        raise HTTPException(status_code=404, detail="Destination branch not found")

    if current_user["role"] == "DIRECTOR":
        assigned_branch_ids = current_user.get("assignedBranchIds") or ([current_user.get("branchId")] if current_user.get("branchId") else [])
        if assigned_branch_ids:
            allowed_branch_ids = {str(branch_id) for branch_id in assigned_branch_ids}
            if str(lead.get("branchId")) not in allowed_branch_ids:
                raise HTTPException(status_code=403, detail="You can only transfer leads in your assigned branch")
            if str(destination_branch_id) not in allowed_branch_ids:
                raise HTTPException(status_code=403, detail="Directors can only transfer leads within their assigned branches")
        elif destination_branch.get("country") != current_user.get("country"):
            raise HTTPException(status_code=403, detail="Directors can only transfer leads within their country")
    elif current_user["role"] != "CEO":
        _ensure_transfer_branch_access(current_user, destination_branch)

    destination_user_branch_ids = destination_user.get("branchIds") or ([destination_user.get("branchId")] if destination_user.get("branchId") else [])
    if destination_user_branch_ids and str(destination_branch_id) not in {str(branch_id) for branch_id in destination_user_branch_ids}:
        raise HTTPException(status_code=400, detail="Destination user is not assigned to the selected branch")

    result = db.leads.update_one(
        {
            "_id": lead_oid,
            "ownerId": lead.get("ownerId"),
            "branchId": lead.get("branchId"),
        },
        transfer_update(destination_user_id, destination_branch_id, current_user["_id"], lead),
    )
    if result.matched_count != 1:
        raise HTTPException(status_code=409, detail="This lead changed during transfer. Refresh the page and try again.")
    db.activities.insert_one({
        "action": "LEAD_TRANSFER",
        "performedBy": current_user["_id"],
        "leadId": lead_oid,
        "sourceUserId": lead.get("ownerId"),
        "destinationUserId": destination_user_id,
        "destinationBranchId": destination_branch_id,
        "transferReason": "Quick transfer from leads list",
        "count": 1,
        "timestamp": datetime.now(timezone.utc),
    })
    return {"message": "Lead transferred successfully"}


# ─── File Notes Endpoints ───────────────────────────────────────────────────

@router.get("/{lead_id}/notes")
def get_lead_notes(lead_id: str, service_index: int | None = Query(None, alias="serviceIndex"), current_user=Depends(get_current_user)):
    # Verify access to the lead
    lead = db.leads.find_one({"_id": ObjectId(lead_id)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    has_access = db.leads.find_one({"_id": lead["_id"], **get_lead_scope_query(current_user)}, {"_id": 1})

    if not has_access:
        raise HTTPException(status_code=403, detail="Access denied")

    validate_service_index(lead, service_index)
    notes_cursor = db.notes.find(service_scoped_query({"leadId": ObjectId(lead_id)}, lead, service_index)).sort("createdAt", -1)

    notes = list(notes_cursor)
    creator_ids = {
        str(note.get("createdBy"))
        for note in notes
        if ObjectId.is_valid(str(note.get("createdBy") or "")) and not note.get("creatorName")
    }
    creators = {
        str(creator["_id"]): creator
        for creator in db.users.find(
            {"_id": {"$in": [ObjectId(creator_id) for creator_id in creator_ids]}},
            {"name": 1, "email": 1},
        )
    } if creator_ids else {}
    for note in notes:
        note["_id"] = str(note["_id"])
        note["leadId"] = str(note["leadId"])
        note["createdBy"] = str(note["createdBy"])
        creator = creators.get(note["createdBy"]) or {}
        note["creatorName"] = note.get("creatorName") or creator.get("name") or creator.get("email") or "Unknown User"
    return _json_safe(notes)


@router.post("/{lead_id}/notes")
async def create_lead_note(
    lead_id: str,
    body: str = Form(...),
    service_index: int | None = Form(None, alias="serviceIndex"),
    sendToClient: bool = Form(False),
    sendToAssigned: bool = Form(False),
    sendToStaff: bool = Form(False),
    sendToOthers: bool = Form(False),
    othersEmails: str = Form(None),
    file: UploadFile = File(None),
    current_user=Depends(get_current_user)
):
    # Verify access to the lead
    lead = db.leads.find_one({"_id": ObjectId(lead_id)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    has_access = db.leads.find_one({"_id": lead["_id"], **get_lead_scope_query(current_user)}, {"_id": 1})

    if not has_access:
        raise HTTPException(status_code=403, detail="Access denied")

    service_index = validate_service_index(lead, service_index)

    attachment = None

    if file and file.filename:
        # File type validation
        ext = os.path.splitext(file.filename)[1].lower()
        allowed_exts = [".png", ".jpg", ".jpeg", ".gif", ".docx", ".doc", ".pdf"]
        if ext not in allowed_exts:
            raise HTTPException(status_code=400, detail=f"Unsupported file format. Supported formats: {', '.join(allowed_exts)}")

        # File size validation (2MB limit)
        contents = await file.read()
        size_bytes = len(contents)
        if size_bytes > 2 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="File exceeds maximum size of 2MB")

        await file.seek(0)

        safe_filename = f"{int(datetime.now().timestamp())}_{file.filename.replace(' ', '_')}"
        notes_dir = os.path.join(UPLOAD_DIR, "notes", lead_id)
        os.makedirs(notes_dir, exist_ok=True)

        file_path = os.path.join(notes_dir, safe_filename)
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        attachment = {
            "filename": file.filename,
            "storedPath": f"notes/{lead_id}/{safe_filename}",
            "size": size_bytes
        }

    note_doc = {
        "leadId": ObjectId(lead_id),
        "serviceIndex": service_index,
        "body": body,
        "sendToClient": sendToClient,
        "sendToAssigned": sendToAssigned,
        "sendToStaff": sendToStaff,
        "sendToOthers": sendToOthers,
        "othersEmails": othersEmails,
        "attachment": attachment,
        "createdAt": datetime.now(timezone.utc),
        "createdBy": ObjectId(current_user["_id"]),
        "creatorName": current_user.get("name", "Unknown User")
    }

    result = db.notes.insert_one(note_doc)
    note_id = str(result.inserted_id)

    # ─── Email dispatch simulations (dev logs only, safe on Vercel) ──────────
    print(f"[DEV] FILE NOTE CREATED FOR LEAD: {lead.get('fullName')} (ID: {lead_id})")

    if sendToClient:
        client_email = lead.get("email", "N/A")
        print(f"[DEV EMAIL] Sent file note to Client ({lead.get('fullName')}) at email: {client_email}")

    if sendToAssigned:
        owner_id = lead.get("ownerId")
        if owner_id:
            owner = db.users.find_one({"_id": ObjectId(owner_id)})
            owner_email = owner.get("email", "N/A") if owner else "N/A"
            owner_name = owner.get("name", "N/A") if owner else "N/A"
            print(f"[DEV EMAIL] Sent file note to Assigned User ({owner_name}) at email: {owner_email}")
        else:
            print("[DEV EMAIL] Cannot send to assigned user: lead has no owner assigned.")

    if sendToStaff:
        branch_id = lead.get("branchId")
        if branch_id:
            staff_users = list(db.users.find({"branchId": branch_id}))
            print(f"[DEV EMAIL] Sent file note to {len(staff_users)} Staff Members of Branch ID {branch_id}")
        else:
            print("[DEV EMAIL] Cannot send to staff: lead has no branchId.")

    if sendToOthers and othersEmails:
        emails_list = [e.strip() for e in othersEmails.split(",") if e.strip()]
        print(f"[DEV EMAIL] Sent file note to custom recipients: {', '.join(emails_list)}")

    # Add activity
    db.activities.insert_one({
        "leadId": ObjectId(lead_id),
        "serviceIndex": service_index,
        "userId": ObjectId(current_user["_id"]),
        "type": "FILE_NOTE",
        "body": f"Added File Note: {body[:100]}...",
        "createdAt": datetime.now(timezone.utc)
    })

    return {"message": "File Note created successfully", "id": note_id}


@router.get("/notes/download/{note_id}")
def download_note_attachment(note_id: str, current_user=Depends(get_current_user)):
    note = db.notes.find_one({"_id": ObjectId(note_id)})
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    if not note.get("leadId") or not db.leads.find_one({"_id": note["leadId"], **get_lead_scope_query(current_user)}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Note not found")

    attachment = note.get("attachment")
    if not attachment:
        raise HTTPException(status_code=404, detail="No attachment for this note")

    file_path = os.path.join(UPLOAD_DIR, attachment["storedPath"])
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File missing on disk")

    return FileResponse(path=file_path, filename=attachment["filename"])


# ─── Duplicate Lead and Service Check Endpoints ──────────────────────────────

@router.get("/{lead_id}/duplicate-check")
def check_duplicate_lead(
    lead_id: str,
    serviceType: str = "",
    productLine: str = "",
    skillsAssessmentBody: str = "",
    current_user=Depends(get_current_user)
):
    if skillsAssessmentBody and serviceType.strip().casefold() in {"tra", "skill assessment"}:
        serviceType = get_assessment_service_type(skillsAssessmentBody)
    lead = db.leads.find_one({"_id": ObjectId(lead_id)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    phones_to_check = set()
    if lead.get("phone"):
        phones_to_check.add(lead["phone"].strip())
        parts = lead["phone"].split(None, 1)
        if len(parts) > 1:
            phones_to_check.add(parts[1].strip())
    if lead.get("phoneNumbers"):
        for pn in lead["phoneNumbers"]:
            num = pn.get("contactNumber")
            if num:
                phones_to_check.add(num.strip())
                code = pn.get("contactCode") or ""
                if code:
                    phones_to_check.add(f"{code} {num}".strip())
                    phones_to_check.add(f"{code}{num}".strip())

    emails_to_check = set()
    if lead.get("email"):
        emails_to_check.add(lead["email"].strip().lower())
    if lead.get("emailAddresses"):
        for em in lead["emailAddresses"]:
            email_val = em.get("emailAddress")
            if email_val:
                emails_to_check.add(email_val.strip().lower())

    or_clauses = []
    for email in emails_to_check:
        or_clauses.append({"email": email})
        or_clauses.append({"emailAddresses.emailAddress": email})
    for phone in phones_to_check:
        or_clauses.append({"phone": phone})
        or_clauses.append({"phoneNumbers.contactNumber": phone})

    if not or_clauses:
        return {"serviceExists": False, "relatedLeads": []}

    duplicates = _active_lead_candidates({"$or": or_clauses})

    results = []
    service_exists = False
    for d in duplicates:
        if serviceType.strip().casefold() in {"tra", "skill assessment", "admission"}:
            same_service = _lead_has_service(d, serviceType, productLine, skillsAssessmentBody)
        else:
            same_service = (
                str(d.get("serviceType") or "").strip().casefold() == serviceType.strip().casefold()
                and str(d.get("productLine") or "").strip().casefold() == productLine.strip().casefold()
            )
            service_rows = d.get("services") or []
            same_service = same_service or any(
                str(service.get("serviceType") or "").strip().casefold() == serviceType.strip().casefold()
                and str(service.get("productLine") or "").strip().casefold() == productLine.strip().casefold()
                for service in service_rows if isinstance(service, dict)
            )
        if same_service and serviceType and productLine:
            service_exists = True
        branch_name = "Unknown"
        if d.get("branchId"):
            branch = db.branches.find_one({"_id": ObjectId(d["branchId"])})
            if branch:
                branch_name = branch.get("name", "Unknown")

        assignee_name = "Unassigned"
        if d.get("ownerId"):
            owner = db.users.find_one({"_id": ObjectId(d["ownerId"])})
            if owner:
                assignee_name = owner.get("name", "Unassigned")

        results.append({
            "id": str(d["_id"]),
            "branchName": branch_name,
            "leadCode": d.get("leadCode") or f"LEAD-{str(d.get('leadNo') or 1).zfill(4)}",
            "createdAt": d.get("createdAt").isoformat() if isinstance(d.get("createdAt"), datetime) else str(d.get("createdAt")),
            "service": d.get("productLine", "Unknown"),
            "serviceType": d.get("serviceType") or "",
            "assigneeName": assignee_name
        })

    return {"serviceExists": service_exists, "relatedLeads": results}


def _copy_client_info_to_service(lead: dict, services: list, source_service_index=None) -> dict:
    """Copy the lead's current client profile into a new service snapshot."""
    client_info = {
        field: deepcopy(lead[field])
        for field in SERVICE_CLIENT_INFO_FIELDS
        if field in lead
    }

    def merge_profile(profile: dict, overwrite: bool):
        for field, value in profile.items():
            if field not in SERVICE_CLIENT_INFO_FIELDS:
                continue
            current_value = client_info.get(field)
            current_has_value = current_value is not None and current_value != "" and current_value != [] and current_value != {}
            if overwrite or field not in client_info or not current_has_value:
                client_info[field] = deepcopy(value)

    # The first service is the default client profile for legacy records.
    if services and isinstance(services[0], dict) and isinstance(services[0].get("clientInfo"), dict):
        merge_profile(services[0]["clientInfo"], overwrite=False)

    # Fill any gaps from other service snapshots, then let the selected service
    # win so users can add a new service from the profile they are viewing.
    for service in services:
        profile = service.get("clientInfo") if isinstance(service, dict) else None
        if isinstance(profile, dict):
            merge_profile(profile, overwrite=False)

    if isinstance(source_service_index, int) and 0 <= source_service_index < len(services):
        source_service = services[source_service_index]
        source_profile = source_service.get("clientInfo") if isinstance(source_service, dict) else None
        if isinstance(source_profile, dict):
            merge_profile(source_profile, overwrite=True)

    return client_info


@router.post("/{lead_id}/duplicate")
def duplicate_lead(
    lead_id: str,
    req: DuplicateLeadRequest,
    current_user=Depends(get_current_user)
):
    lead = db.leads.find_one({"_id": ObjectId(lead_id)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    requested_type = req.serviceType or ""
    if requested_type.casefold() in {"tra", "skill assessment"}:
        if not req.skillsAssessmentBody:
            raise HTTPException(status_code=400, detail="Choose a Skills Assessment Body.")
        requested_type = get_assessment_service_type(req.skillsAssessmentBody)
    requested_product_line = req.englishExam if requested_type == "English Exams" else (req.admissionSubCourse or req.admissionCourse) if requested_type == "Admission" else req.productLine
    if requested_type == "English Exams" and not requested_product_line:
        raise HTTPException(status_code=400, detail="Choose an English exam.")
    if requested_type == "English Exams" and not req.englishExamCountry:
        raise HTTPException(status_code=400, detail="Choose a country.")
    if requested_type == "Admission" and not requested_product_line:
        raise HTTPException(status_code=400, detail="Choose an admission course.")
    if requested_type == "Admission" and not req.admissionCountry:
        raise HTTPException(status_code=400, detail="Choose a country.")
    if _find_duplicate_service_lead(lead, requested_type, requested_product_line, req.skillsAssessmentBody):
        raise _duplicate_service_error(requested_type, requested_product_line)

    now = datetime.now(timezone.utc)
    services = [dict(service) for service in (lead.get("services") or []) if isinstance(service, dict)]
    if not services and any(lead.get(key) for key in ("serviceType", "productLine", "preferredVisa", "skillsAssessmentBody")):
        original_service = {
            "productLine": lead.get("productLine") or "",
            "assignTo": str(lead.get("ownerId") or ""),
            "leadStatus": lead.get("leadStatus") or "NEW",
            "leadQuality": lead.get("leadQuality") or "",
            "source": lead.get("source") or "",
            "comments": lead.get("notes") or lead.get("comments") or "",
        }
        if lead.get("serviceType"):
            original_service["serviceType"] = lead["serviceType"]
        if lead.get("skillsAssessmentBody"):
            original_service["skillsAssessmentBody"] = lead["skillsAssessmentBody"]
        services.append(original_service)

    new_service = {
        "productLine": requested_product_line,
        "assignTo": str(req.ownerId),
        "leadStatus": "NEW",
        "leadQuality": "1",
        "source": lead.get("source", "WEBSITE"),
        "comments": req.comments or ""
    }
    if requested_type:
        new_service["serviceType"] = requested_type
    if requested_type == "Work Permit" and req.workPermitType:
        new_service["workPermitType"] = req.workPermitType.strip()
    if requested_type == "English Exams":
        new_service["englishExam"] = req.englishExam
        new_service["englishExamCountry"] = req.englishExamCountry
    if requested_type == "Admission":
        new_service["admissionCourse"] = req.admissionCourse
        if req.admissionSubCourse:
            new_service["admissionSubCourse"] = req.admissionSubCourse
        new_service["courseName"] = req.admissionSubCourse or req.admissionCourse
        new_service["admissionCountry"] = req.admissionCountry
        new_service["admissionCreatedAt"] = now
        new_service["admissionStatus"] = "Active"
    if req.skillsAssessmentBody:
        new_service["skillsAssessmentBody"] = req.skillsAssessmentBody
    if requested_type in {"TRA", "Skill Assessment"}:
        new_service["skillsAssessmentBody"] = req.skillsAssessmentBody
    new_service["clientInfo"] = _copy_client_info_to_service(
        lead,
        services,
        req.sourceServiceIndex,
    )
    if requested_type in {"TRA", "Skill Assessment"}:
        security_qa = req.traSecurityQA or []
        first_security_qa = next((item for item in security_qa if item.get("question") or item.get("answer")), {})
        credentials = {
            "traId": req.traId or "",
            "traPassword": req.traPassword or "",
            "traSecurityQA": security_qa,
            "traSecurityQuestion": first_security_qa.get("question", ""),
            "traSecurityAnswer": first_security_qa.get("answer", ""),
        }
        new_service.update(credentials)

    services.append(new_service)
    updates = {"services": services, "updatedAt": now}
    if ("isQuickLead" not in lead and not any(lead.get(key) for key in
            ("source", "serviceType", "preferredVisa", "productLine")) and not lead.get("services")):
        updates["isQuickLead"] = True
    if requested_type == "TRA":
        updates.update(credentials)
        updates["skillsAssessmentBody"] = req.skillsAssessmentBody
    db.leads.update_one({"_id": lead["_id"]}, {"$set": updates})
    from utils.student_pipeline import ensure_student_case
    ensure_student_case(db, {**lead, **updates}, current_user["_id"])
    new_id = str(lead["_id"])

    # Audit log
    db.activities.insert_one({
        "leadId": ObjectId(lead_id),
        "userId": ObjectId(current_user["_id"]),
        "type": "SYSTEM",
        "body": f"Added {requested_type or 'service'} service for {requested_product_line} to this lead.",
        "createdAt": now
    })

    if req.comments:
        db.notes.insert_one({
            "leadId": lead["_id"],
            "body": req.comments,
            "sendToClient": req.sendEmail,
            "sendToAssigned": True,
            "sendToStaff": False,
            "sendToOthers": False,
            "createdAt": now,
            "createdBy": ObjectId(current_user["_id"]),
            "creatorName": current_user.get("name", "Unknown User")
        })

    if req.followupType:
        db.activities.insert_one({
            "leadId": lead["_id"],
            "userId": ObjectId(current_user["_id"]),
            "type": req.followupType,
            "subject": f"Scheduled {req.followupType}",
            "outcome": "Follow Up Later",
            "body": req.comments or f"Scheduled followup for service {req.productLine}",
            "createdAt": now
        })

    return {"message": "Service added to the existing lead successfully", "id": new_id}


@router.post("/{lead_id}/send-email")
def send_lead_email(lead_id: str, current_user=Depends(get_current_user)):
    from routes.documents import agreement_bytes
    from utils.lead_email import prepare_email

    if not ObjectId.is_valid(lead_id):
        raise HTTPException(status_code=400, detail="Invalid lead ID")
    lead = db.leads.find_one({"_id": ObjectId(lead_id), **get_lead_scope_query(current_user)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    documents = list(db.documents.find({"leadId": lead["_id"]}).sort("uploadedAt", 1))
    recipient, html, text, attachments = prepare_email(lead, documents, agreement_bytes)
    sent, message = send_reminder_email(
        recipient, "Your details and documents - Pangaea Pathways", html, text,
        attachments=attachments,
    )
    if not sent:
        raise HTTPException(status_code=502, detail=message)
    return {"message": "Email accepted for delivery.", "recipientEmail": recipient,
            "attachmentCount": len(attachments)}
