from fastapi import APIRouter, Depends, UploadFile, File, HTTPException
from datetime import datetime, timezone
from bson import ObjectId
from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query
from utils.service_scope import validate_service_index
from utils.trash import archive_record
from pydantic import BaseModel
from typing import Optional
import os
import shutil
import re
from utils.student_pipeline import ensure_student_case, PIPELINE_STAGES, STUDENT_PRODUCTS, STUDENT_SERVICE_PATTERN

UPLOAD_DIR = "/tmp/uploads" if os.environ.get("VERCEL") else os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "public", "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

router = APIRouter(prefix="/api/immigration", tags=["Immigration Cases"])

class ImmigrationCaseCreate(BaseModel):
    clientId: str
    visaTemplateId: Optional[str] = None
    visaType: Optional[str] = None
    targetCountry: Optional[str] = None
    productLine: Optional[str] = None
    serviceIndex: Optional[int] = None
    model_config = {"extra": "allow"}

def require_roles(required_roles: list):
    def role_checker(current_user: dict = Depends(get_current_user)):
        if not any(role in current_user.get("role", "").split(",") for role in required_roles) and current_user.get("role") not in required_roles:
            pass
        if current_user.get("role") not in required_roles and "ADMIN" not in required_roles:
           if current_user.get("role") not in required_roles:
               raise HTTPException(status_code=403, detail="Insufficient privileges")
        return current_user
    return role_checker

@router.get("/templates")
def get_visa_templates(current_user: dict = Depends(get_current_user)):
    templates = list(db.visa_templates.find())
    for t in templates:
        t["_id"] = str(t["_id"])
    return templates


@router.post("/sync-student-leads")
def sync_student_leads(current_user: dict = Depends(get_current_user)):
    created = 0
    student = {"$regex": STUDENT_SERVICE_PATTERN, "$options": "i"}
    query = {"$and": [get_lead_scope_query(current_user), {"$or": [
        *[{key: student} for key in ("preferredVisa", "visaType", "serviceType", "services.serviceType")],
        *[{key: {"$regex": r"^\s*(" + "|".join(STUDENT_PRODUCTS) + r")\s*$", "$options": "i"}}
          for key in ("productLine", "services.productLine")],
    ]}]}
    for lead in db.leads.find(query):
        created += int(ensure_student_case(db, lead, current_user["_id"]))
    return {"created": created}

@router.post("/cases")
def create_immigration_case(
    payload: Optional[ImmigrationCaseCreate] = None,
    client_id: Optional[str] = None,
    template_id: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    """Creates a case and instantiates the dynamic checklist."""
    c_id = client_id
    t_id = template_id
    v_type = None
    t_country = None
    p_line = None

    if payload:
        if payload.clientId:
            c_id = payload.clientId
        if payload.visaTemplateId:
            t_id = payload.visaTemplateId
        v_type = payload.visaType
        t_country = payload.targetCountry
        p_line = payload.productLine

    if not c_id:
        raise HTTPException(status_code=400, detail="client_id or clientId is required")

    try:
        lead_oid = ObjectId(c_id)
    except Exception:
        raise HTTPException(status_code=404, detail="Lead not found")
    lead = db.leads.find_one({"_id": lead_oid, **get_lead_scope_query(current_user)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    service_index = validate_service_index(lead, payload.serviceIndex if payload else None)

    # Generate a random valid ObjectId as template ID if none is valid or provided
    is_valid_oid = t_id and len(t_id) == 24 and all(c in "0123456789abcdefABCDEF" for c in t_id)
    if not is_valid_oid:
        t_id = str(ObjectId())

    template = db.visa_templates.find_one({"_id": ObjectId(t_id)})
    if not template:
        # Check if we should define requirements based on visaType
        mock_reqs = [
            {"documentName": "Passport", "isMandatory": True, "description": "Valid passport"},
            {"documentName": "Proof of Funds", "isMandatory": True, "description": "Bank statements or financial support"},
            {"documentName": "Application Form", "isMandatory": True, "description": "Completed visa application form"}
        ]
        if v_type == "Student":
            mock_reqs.append({"documentName": "Letter of Acceptance", "isMandatory": True, "description": "Official school acceptance letter"})
            mock_reqs.append({"documentName": "Academic Transcripts", "isMandatory": False, "description": "High school/university certificates"})
            mock_reqs.append({"documentName": "IELTS/Language Test", "isMandatory": False, "description": "Proof of English proficiency"})
        elif v_type == "PR":
            mock_reqs.append({"documentName": "Education Credential Assessment (ECA)", "isMandatory": True, "description": "WES or equivalent report"})
            mock_reqs.append({"documentName": "Language Test Results", "isMandatory": True, "description": "IELTS or CELPIP scorecard"})
            mock_reqs.append({"documentName": "Police Clearance Certificate", "isMandatory": True, "description": "PCC from country of residence"})
        elif v_type == "Work":
            mock_reqs.append({"documentName": "Job Offer Letter", "isMandatory": True, "description": "Signed employment contract"})
            mock_reqs.append({"documentName": "LMIA or Equivalent Support", "isMandatory": False, "description": "Labour Market Impact Assessment"})
        elif v_type == "Visitor":
            mock_reqs.append({"documentName": "Travel Itinerary", "isMandatory": False, "description": "Flight booking or tour plan"})
            mock_reqs.append({"documentName": "Invitation Letter", "isMandatory": False, "description": "Letter from relative/friend in target country"})

        db.visa_templates.insert_one({"_id": ObjectId(t_id), "documentRequirements": mock_reqs})
        template = {"documentRequirements": mock_reqs}
        
    checklist = [
        {
            "documentName": req["documentName"],
            "isMandatory": req["isMandatory"],
            "status": "Pending Upload",
            "fileUrl": None,
            "rejectionReason": None,
            "uploadedAt": None
        }
        for req in template.get("documentRequirements", [])
    ]
        
    new_case = {
        "clientId": lead_oid,
        "visaTemplateId": ObjectId(t_id),
        "trackingId": f"CASE-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}",
        "pipelineStage": "Intake",
        "stage": "Intake",
        "documents": checklist,
        "assignedAgentId": ObjectId(current_user["_id"]),
        "visaType": v_type or "Student",
        "targetCountry": t_country or "Canada",
        "productLine": p_line or "CANADA",
        "createdAt": datetime.now(timezone.utc),
        "updatedAt": datetime.now(timezone.utc)
    }
    if service_index is not None:
        new_case["serviceIndex"] = service_index
    
    result = db.immigration_cases.insert_one(new_case)
    return {"message": "Case successfully created", "caseId": str(result.inserted_id), "trackingId": new_case["trackingId"]}

@router.get("/cases")
def get_immigration_cases(current_user: dict = Depends(get_current_user)):
    visible_leads = list(db.leads.find(get_lead_scope_query(current_user), {"_id": 1, "firstName": 1, "lastName": 1, "fullName": 1, "leadNo": 1, "leadCode": 1}))
    lead_ids = [lead["_id"] for lead in visible_leads]
    query = {"clientId": {"$in": lead_ids + [str(lead_id) for lead_id in lead_ids]}}

    cases = list(db.immigration_cases.find(query))
    
    leads_map = {}
    for l in visible_leads:
        first = l.get("firstName")
        last = l.get("lastName")
        if first or last:
            name = f"{first or ''} {last or ''}".strip()
        else:
            name = l.get("fullName") or "Unknown Client"
            
        leads_map[str(l["_id"])] = {
            "name": name,
            "leadNo": l.get("leadNo"),
            "leadCode": l.get("leadCode"),
        }
    
    for case in cases:
        case["_id"] = str(case["_id"])
        c_id = str(case["clientId"])
        case["clientId"] = c_id
        
        lead_info = leads_map.get(c_id)
        if lead_info:
            case["clientName"] = lead_info["name"]
            if lead_info.get("leadCode"):
                case["leadCode"] = lead_info["leadCode"]
            elif lead_info.get("leadNo"):
                case["leadCode"] = f"LEAD-{str(lead_info['leadNo']).zfill(4)}"
            else:
                case["leadCode"] = None
        else:
            case["clientName"] = f"Lead #{c_id[:8]}"
            case["leadCode"] = None
            
        if "visaTemplateId" in case:
            case["visaTemplateId"] = str(case["visaTemplateId"])
        if "assignedAgentId" in case:
            case["assignedAgentId"] = str(case["assignedAgentId"])
    return cases

@router.get("/cases/{case_id}")
def get_immigration_case(case_id: str, current_user: dict = Depends(get_current_user)):
    case = db.immigration_cases.find_one({"_id": ObjectId(case_id)})
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")

    lead_query = {"$and": [get_lead_scope_query(current_user),
                              {"_id": ObjectId(str(case["clientId"]))}]}
    if not db.leads.find_one(lead_query):
        raise HTTPException(status_code=403, detail="Access denied to this case")
    case["_id"] = str(case["_id"])
    c_id = str(case["clientId"])
    case["clientId"] = c_id
    
    # Try finding lead, supporting both string and ObjectId _id types
    lead = None
    try:
        lead = db.leads.find_one({"_id": ObjectId(c_id)})
    except Exception:
        pass
    if not lead:
        lead = db.leads.find_one({"_id": c_id})
        
    if lead:
        first = lead.get("firstName")
        last = lead.get("lastName")
        if first or last:
            case["clientName"] = f"{first or ''} {last or ''}".strip()
        else:
            case["clientName"] = lead.get("fullName") or "Unknown Client"
        if lead.get("leadNo"):
            case["leadCode"] = f"LEAD-{str(lead.get('leadNo')).zfill(4)}"
        else:
            case["leadCode"] = None
    else:
        case["clientName"] = f"Lead #{c_id[:8]}"
        case["leadCode"] = None
    
    if "visaTemplateId" in case:
        case["visaTemplateId"] = str(case["visaTemplateId"])
    if "assignedAgentId" in case:
        case["assignedAgentId"] = str(case["assignedAgentId"])
    return case

@router.post("/cases/{case_id}/documents/{document_name}/upload")
def upload_document(
    case_id: str, 
    document_name: str, 
    file: UploadFile = File(...), 
    current_user: dict = Depends(get_current_user)
):
    """Handles secure file uploads to Cloud Storage and updates the specific document status."""
    safe_filename = f"{int(datetime.now().timestamp())}_{file.filename.replace(' ', '_')}"
    case_dir = os.path.join(UPLOAD_DIR, "cases", case_id)
    os.makedirs(case_dir, exist_ok=True)
    
    file_path = os.path.join(case_dir, safe_filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    secure_url = f"/api/documents/cases/{case_id}/{safe_filename}"
    
    result = db.immigration_cases.update_one(
        {
            "_id": ObjectId(case_id), 
            "documents.documentName": document_name
        },
        {"$set": {
            "documents.$.fileUrl": secure_url,
            "documents.$.status": "Pending Review",
            "documents.$.uploadedAt": datetime.now(timezone.utc),
            "updatedAt": datetime.now(timezone.utc)
        }}
    )
    
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Case or Document requirement not found")
        
    return {"message": "Document uploaded securely", "url": secure_url}

@router.patch("/cases/{case_id}/stage")
def update_case_stage(case_id: str, stage_data: dict, current_user: dict = Depends(get_current_user)):
    new_stage = stage_data.get("stage")
    if new_stage not in PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail="Invalid pipeline stage")
    get_immigration_case(case_id, current_user)
        
    update_fields = {
        "pipelineStage": new_stage, 
        "stage": new_stage, 
        "updatedAt": datetime.now(timezone.utc)
    }
    if new_stage == "Approved":
        update_fields["approvedAt"] = datetime.now(timezone.utc)
    else:
        update_fields["approvedAt"] = None
        
    db.immigration_cases.update_one(
        {"_id": ObjectId(case_id)}, 
        {"$set": update_fields}
    )
    return {"message": "Stage updated"}

@router.patch("/cases/{case_id}/documents/{document_name}/verify")
def verify_document(case_id: str, document_name: str, payload: dict, current_user: dict = Depends(get_current_user)):
    status = payload.get("status")
    reason = payload.get("reason")
    
    if status not in ["Approved", "Rejected"]:
        raise HTTPException(status_code=400, detail="Invalid status")
        
    db.immigration_cases.update_one(
        {"_id": ObjectId(case_id), "documents.documentName": document_name},
        {"$set": {
            "documents.$.status": status,
            "documents.$.rejectionReason": reason if status == "Rejected" else None,
            "updatedAt": datetime.now(timezone.utc)
        }}
    )
    return {"message": f"Document {status}"}

def _enrich_public_case(case: dict) -> dict:
    """Attach client name + lead code to a case dict (for public responses)."""
    case["_id"] = str(case["_id"])
    c_id = str(case["clientId"])
    case["clientId"] = c_id

    lead = None
    try:
        lead = db.leads.find_one({"_id": ObjectId(c_id)})
    except Exception:
        pass
    if not lead:
        lead = db.leads.find_one({"_id": c_id})

    if lead:
        first = lead.get("firstName")
        last = lead.get("lastName")
        if first or last:
            case["clientName"] = f"{first or ''} {last or ''}".strip()
        else:
            case["clientName"] = lead.get("fullName") or "Unknown Client"
        if lead.get("leadNo"):
            case["leadCode"] = f"LEAD-{str(lead.get('leadNo')).zfill(4)}"
            case["leadNo"] = lead.get("leadNo")
        else:
            case["leadCode"] = None
            case["leadNo"] = None
    else:
        case["clientName"] = f"Lead #{c_id[:8]}"
        case["leadCode"] = None
        case["leadNo"] = None

    if "visaTemplateId" in case and case["visaTemplateId"]:
        case["visaTemplateId"] = str(case["visaTemplateId"])
    if "assignedAgentId" in case and case["assignedAgentId"]:
        case["assignedAgentId"] = str(case["assignedAgentId"])
    return case


class PublicTrackSearch(BaseModel):
    type: str
    query: str


@router.post("/public/search")
def public_track_search(payload: PublicTrackSearch):
    """Public endpoint to search cases by caseNo / trackingId, leadNo, or client name.

    type in: "caseNo" | "leadNo" | "name"
    Returns: { "matches": [ ...enriched cases... ] }
    """
    search_type = (payload.type or "").strip().lower()
    query = (payload.query or "").strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query is required")

    cases = []

    if search_type in ("caseno", "case_no", "case", "trackingid", "tracking"):
        case = db.immigration_cases.find_one({"trackingId": {"$regex": f"^{re.escape(query)}$", "$options": "i"}})
        if case:
            cases = [case]
        else:
            cases = []

    elif search_type in ("leadno", "lead_no", "lead"):
        normalized = query.upper().replace(" ", "")
        if normalized.startswith("LEAD-"):
            normalized = normalized[5:]
        try:
            lead_no_int = int(normalized)
        except ValueError:
            lead_no_int = None

        matching_lead_ids = []
        lead_conditions = [{"leadCode": {"$regex": "^" + re.escape(query) + "$", "$options": "i"}}]
        if lead_no_int is not None:
            lead_conditions.append({"leadNo": {"$in": [lead_no_int, str(lead_no_int)]}})
        matching_lead_ids = [lead["_id"] for lead in db.leads.find({"$or": lead_conditions}, {"_id": 1})]

        if matching_lead_ids:
            cases = list(db.immigration_cases.find({"clientId": {"$in": matching_lead_ids + [str(lead_id) for lead_id in matching_lead_ids]}}))

    elif search_type in ("name", "clientname", "client_name", "client"):
        name_tokens = [t for t in query.lower().split() if t]
        if not name_tokens:
            raise HTTPException(status_code=400, detail="Name is required")

        lead_conditions = []
        for token in name_tokens:
            escaped = re.escape(token)
            lead_conditions.append({"$or": [
                {"firstName": {"$regex": escaped, "$options": "i"}},
                {"lastName":  {"$regex": escaped, "$options": "i"}},
                {"fullName":  {"$regex": escaped, "$options": "i"}},
            ]})
        matching_lead_ids = [l["_id"] for l in db.leads.find({"$and": lead_conditions}, {"_id": 1}).limit(50)]
        if matching_lead_ids:
            cases = list(db.immigration_cases.find({"clientId": {"$in": matching_lead_ids + [str(lead_id) for lead_id in matching_lead_ids]}}).limit(50))

    else:
        raise HTTPException(status_code=400, detail="Invalid search type. Use 'caseNo', 'leadNo', or 'name'.")

    enriched = [_enrich_public_case(c) for c in cases]
    return {"matches": enriched, "count": len(enriched), "message": "Lead found, but no immigration application is linked yet." if not cases and search_type in ("leadno", "lead_no", "lead", "name", "clientname", "client_name", "client") and matching_lead_ids else None}


@router.get("/public/cases/{tracking_id}")
def get_public_case(tracking_id: str):
    case = db.immigration_cases.find_one({"trackingId": {"$regex": f"^{tracking_id}$", "$options": "i"}})
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    return _enrich_public_case(case)

@router.post("/public/cases/{case_id}/documents/{document_name}/upload")
def upload_public_document(
    case_id: str, 
    document_name: str, 
    file: UploadFile = File(...)
):
    """Handles public file uploads for case document checklists."""
    safe_filename = f"{int(datetime.now().timestamp())}_{file.filename.replace(' ', '_')}"
    case_dir = os.path.join(UPLOAD_DIR, "cases", case_id)
    os.makedirs(case_dir, exist_ok=True)
    
    file_path = os.path.join(case_dir, safe_filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    secure_url = f"/api/documents/cases/{case_id}/{safe_filename}"
    
    result = db.immigration_cases.update_one(
        {
            "_id": ObjectId(case_id), 
            "documents.documentName": document_name
        },
        {"$set": {
            "documents.$.fileUrl": secure_url,
            "documents.$.status": "Pending Review",
            "documents.$.uploadedAt": datetime.now(timezone.utc),
            "updatedAt": datetime.now(timezone.utc)
        }}
    )
    
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Case or Document requirement not found")
        
    return {"message": "Document uploaded securely", "url": secure_url}

@router.delete("/cases/{case_id}")
def delete_immigration_case(case_id: str, current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "CEO" and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Only CEO can delete immigration cases")

    try:
        oid = ObjectId(case_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid case ID")
    case = db.immigration_cases.find_one({"_id": oid})
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    archive_record("immigration_cases", case, "Immigration Cases", "Immigration Case", current_user, case.get("trackingId") or case.get("clientName") or case_id)
    return {"message": "Case moved to Trash"}



@router.post("/search")
def search_portal_records(payload: PublicTrackSearch, current_user=Depends(get_current_user)):
    """Authenticated CRM search, limited to leads visible to the current user."""
    query = payload.query.strip()
    kind = payload.type.strip().lower()
    if not query:
        raise HTTPException(status_code=400, detail="Enter a search value")
    scope = get_lead_scope_query(current_user)
    if kind == "caseno":
        candidates = db.immigration_cases.find({"trackingId": {"$regex": "^" + re.escape(query) + "$", "$options": "i"}})
        matches = []
        for case in candidates:
            try:
                lead_id = ObjectId(str(case["clientId"]))
            except Exception:
                continue
            if db.leads.find_one({"$and": [scope, {"_id": lead_id}]}):
                matches.append(_enrich_public_case(case))
        return {"matches": matches, "count": len(matches)}
    if kind == "leadno":
        alternatives = [{"leadCode": {"$regex": "^" + re.escape(query) + "$", "$options": "i"}}]
        numeric = query.upper().replace(" ", "").removeprefix("LEAD-")
        if numeric.isdigit():
            alternatives.append({"leadNo": {"$in": [int(numeric), str(int(numeric))]}})
        condition = {"$or": alternatives}
    elif kind == "name":
        condition = {"$and": [{"$or": [{field: {"$regex": re.escape(token), "$options": "i"}} for field in ("fullName", "firstName", "lastName")]} for token in query.split()]}
    else:
        raise HTTPException(status_code=400, detail="Invalid search type")
    matches = []
    for lead in db.leads.find({"$and": [scope, condition]}).limit(50):
        cases = list(db.immigration_cases.find({"clientId": {"$in": [lead["_id"], str(lead["_id"])]}}))
        if cases:
            matches.extend(_enrich_public_case(case) for case in cases)
        else:
            matches.append({
                "_id": str(lead["_id"]), "clientId": str(lead["_id"]), "recordType": "lead",
                "clientName": lead.get("fullName") or " ".join(filter(None, [lead.get("firstName"), lead.get("lastName")])) or "Unnamed Client",
                "leadCode": lead.get("leadCode") or ("LEAD-" + str(lead["leadNo"]).zfill(4) if lead.get("leadNo") else None),
                "trackingId": None, "pipelineStage": (lead.get("leadStatus") or "NEW").replace("_", " ").title(),
                "documents": [],
            })
    return {"matches": matches, "count": len(matches)}
