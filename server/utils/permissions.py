"""Permission helpers shared by CRM authentication and access-control routes."""

from fastapi import HTTPException, Request
from bson import ObjectId
from utils.db import db
from utils.tra_activity import is_tra_assessment_body, is_tra_lead


ACTION_KEYS = ("entry", "edit", "delete", "list", "reminder", "payment")

MODULE_ACTIONS = {
    "dashboard": ("list",),
    "chat": ("list",),
    "executive": ("entry", "list"),
    "leads": ACTION_KEYS,
    "immigration": ("entry", "edit", "delete", "list"),
    "appointments": ("entry", "edit", "delete", "list", "reminder"),
    "client_portal": ("entry", "edit", "list"),
    "useful_links": ("list",),
    "imp_forms": ("entry", "edit", "list"),
    "admissions": ("entry", "edit", "delete", "list", "reminder", "payment"),
    "passport_expiry": ("list", "reminder"),
    "visa_expiry": ("list", "reminder"),
    "skill_assessment": ("entry", "edit", "delete", "list", "reminder"),
    "tra": ("entry", "edit", "delete", "list", "reminder"),
    "eoi": ACTION_KEYS,
    "finance": ("entry", "edit", "delete", "list", "payment"),
    "vevo": ("list", "entry"),
    "colleges": ("entry", "edit", "delete", "list"),
    "eligibility_check": ("list",),
    "attendance": ("entry", "edit", "list"),
    "tasks": ("entry", "edit", "delete", "list", "reminder"),
    "announcements": ("entry", "edit", "delete", "list"),
    "hr": ("entry", "edit", "delete", "list"),
    "agreements": ("entry", "edit", "delete", "list", "payment"),
    "documents": ("entry", "edit", "delete", "list"),
    "branches": ("entry", "edit", "delete", "list"),
    "team": ("entry", "edit", "delete", "list"),
    "trash": ("delete", "list"),
    "activity_logs": ("list",),
}

BASE_ROLES = ("DIRECTOR", "BRANCH_ADMIN", "ADMIN", "HR")


def is_master_admin(user: dict) -> bool:
    return user.get("role") == "CEO" or user.get("systemRole") == "MASTER_ADMIN"


def is_separate_master_admin(user: dict) -> bool:
    return user.get("role") == "MASTER_ADMIN" or user.get("systemRole") == "MASTER_ADMIN"


def normalize_permissions(value) -> dict:
    """Validate and normalize a module/action permission matrix."""
    if not isinstance(value, dict):
        raise HTTPException(status_code=400, detail="Permissions must be a module matrix.")

    normalized = {}
    unknown_modules = set(value) - set(MODULE_ACTIONS)
    if unknown_modules:
        raise HTTPException(status_code=400, detail=f"Unknown permission modules: {', '.join(sorted(unknown_modules))}")

    for module, actions in MODULE_ACTIONS.items():
        selected = value.get(module, {})
        if not isinstance(selected, dict):
            raise HTTPException(status_code=400, detail=f"Permissions for {module} must be an action map.")
        unknown_actions = set(selected) - set(ACTION_KEYS)
        if unknown_actions:
            raise HTTPException(status_code=400, detail=f"Unknown actions for {module}: {', '.join(sorted(unknown_actions))}")
        if any(not isinstance(selected[action], bool) for action in selected):
            raise HTTPException(status_code=400, detail=f"Permissions for {module} must use true/false values.")
        normalized[module] = {
            action: selected.get(action, False) if action in MODULE_ACTIONS[module] else False
            for action in ACTION_KEYS
        }
    return normalized


def user_has_permission(user: dict, module: str, action: str) -> bool:
    if is_master_admin(user):
        return True
    permissions = user.get("permissions")
    # Legacy users without an assigned role or explicit individual override keep role-based access.
    if not isinstance(permissions, dict):
        return not user.get("accessRoleId") and not user.get("individualPermissions")
    module_permissions = permissions.get(module, {})
    if isinstance(module_permissions, (list, tuple, set)):
        return action in module_permissions
    return bool(module_permissions.get(action, False)) if isinstance(module_permissions, dict) else False


def lead_matches_module(lead: dict, module: str) -> bool:
    if not lead:
        return False
    services = [item for item in (lead.get("services") or []) if isinstance(item, dict)]
    sources = [lead, *services]
    if isinstance(lead.get("traDetails"), dict):
        sources.append(lead["traDetails"])

    if module == "tra":
        if is_tra_lead(lead):
            return True
        if any(
            "".join(character for character in str(source.get("serviceType") or source.get("preferredVisa") or "").casefold() if character.isalnum()).startswith("tra")
            for source in sources
        ):
            return True
        return any(
            "".join(character for character in str(service or "").casefold() if character.isalnum()).startswith("tra")
            for service in (lead.get("services") or [])
            if isinstance(service, str)
        )
    if module == "skill_assessment":
        for source in sources:
            service_type = "".join(character for character in str(source.get("serviceType") or source.get("preferredVisa") or "").casefold() if character.isalnum())
            body = source.get("skillsAssessmentBody") or source.get("assessmentBody") or source.get("mainAssessment")
            if service_type.startswith("tra") or "skillassessment" in service_type:
                if (body and not is_tra_assessment_body(body)) or (not body and "skillassessment" in service_type):
                    return True
            elif not service_type and body and not is_tra_assessment_body(body):
                return True
        return False
    if module == "admissions":
        if any(
            str(source.get("serviceType") or "").strip().casefold() == "admission"
            or bool(source.get("admissionCourse"))
            for source in sources
        ):
            return True
        return not lead.get("admissionDeletedAt") and bool(lead.get("admissionDetails"))
    return module == "leads"


def _requested_lead_id(request: Request):
    parts = [part for part in request.url.path.split("/") if part]
    if "notes" in parts and "download" in parts:
        index = parts.index("download")
        note_id = parts[index + 1] if len(parts) > index + 1 else ""
        if ObjectId.is_valid(note_id):
            note = db.notes.find_one({"_id": ObjectId(note_id)}, {"leadId": 1})
            lead_id = note.get("leadId") if note else None
            if isinstance(lead_id, ObjectId):
                return str(lead_id)
            if ObjectId.is_valid(str(lead_id or "")):
                return str(lead_id)
    if "leads" in parts:
        index = parts.index("leads")
        candidate = parts[index + 1] if len(parts) > index + 1 else ""
        return candidate if ObjectId.is_valid(candidate) else None
    if "lead" in parts:
        index = parts.index("lead")
        candidate = parts[index + 1] if len(parts) > index + 1 else ""
        return candidate if ObjectId.is_valid(candidate) else None
    if "documents" in parts and "download" in parts:
        index = parts.index("download")
        document_id = parts[index + 1] if len(parts) > index + 1 else ""
        if ObjectId.is_valid(document_id):
            document = db.documents.find_one({"_id": ObjectId(document_id)}, {"leadId": 1})
            lead_id = document.get("leadId") if document else None
            if isinstance(lead_id, ObjectId):
                return str(lead_id)
            if ObjectId.is_valid(str(lead_id or "")):
                return str(lead_id)
    return None


def _request_lead_matches_module(request: Request, module: str) -> bool:
    lead_id = _requested_lead_id(request)
    if not lead_id:
        return False
    lead = db.leads.find_one({"_id": ObjectId(lead_id)}, {"serviceType": 1, "preferredVisa": 1, "services": 1, "traDetails": 1, "skillsAssessmentBody": 1, "assessmentBody": 1, "mainAssessment": 1, "admissionCourse": 1, "admissionDeletedAt": 1, "admissionDetails": 1})
    return lead_matches_module(lead, module)


def _method_action(method: str, path: str) -> str:
    lowered = path.casefold()
    if "/transfer" in lowered:
        return "edit"
    if lowered.startswith("/api/trash/"):
        return "delete"
    if "/payments" in lowered or "/payment" in lowered:
        if method.upper() == "DELETE":
            return "delete"
        if method.upper() in {"POST", "PUT", "PATCH"}:
            return "payment"
        return "list"
    if "/rules" in lowered:
        return "edit"
    if "/alerts" in lowered:
        return "reminder"
    if any(marker in lowered for marker in ("/reminder", "/send-email", "/send-reminder")):
        return "reminder"
    if lowered.endswith("/read") or lowered.endswith("/acknowledge") or lowered.endswith("/toggle"):
        return "list" if lowered.endswith("/read") or lowered.endswith("/acknowledge") else "edit"
    return {
        "GET": "list",
        "POST": "entry",
        "PUT": "edit",
        "PATCH": "edit",
        "DELETE": "delete",
    }.get(method.upper(), "list")


def required_permissions(request: Request):
    """Return permission alternatives for this API request, or None if public/support."""
    path = request.url.path.rstrip("/") or "/"
    method = request.method.upper()

    if path == "/api/health" or path.startswith("/api/meta/") and path != "/api/meta/branches":
        return None
    if path == "/api/audit-logs/page-view":
        return None
    # Internal chat is available to every authenticated CRM login and is not
    # controlled by the per-module CRM permission matrix.
    if path == "/api/chat" or path.startswith("/api/chat/"):
        return None
    # Every authenticated CRM user can view the organization chart. Its write
    # endpoints enforce CEO-only access directly in the executive router.
    if path == "/api/executives" or path.startswith("/api/executives/"):
        return None
    if path in {"/api/auth/me", "/api/auth/logout", "/api/users/me", "/api/users/me/photo"}:
        return None
    if path.startswith("/api/auth/"):
        if path in {"/api/auth/create-user", "/api/auth/google/create-account"}:
            return [("team", _method_action(method, path))]
        return None
    if path == "/api/meta/branches" or path.startswith("/api/meta/branches/"):
        return None if method == "GET" else [("branches", _method_action(method, path))]

    if path.startswith("/api/users/assignable/lead/"):
        module = request.query_params.get("module", "leads")
        if module not in {"leads", "admissions", "skill_assessment", "tra"}:
            raise HTTPException(status_code=400, detail="Invalid lead module.")
        if module != "leads" and not _request_lead_matches_module(request, module):
            raise HTTPException(status_code=404, detail="The lead is not part of this module.")
        return [(module, "list")]

    if path.startswith("/api/access-control/"):
        return None
    if path.startswith("/api/agreements") or path.startswith("/api/digio"):
        return [("agreements", _method_action(method, path))]
    if path == "/api/appointments/me":
        return [("appointments", "list"), ("appointments", "reminder")]
    if path == "/api/eligibility-check/screen" and method == "POST":
        return [("eligibility_check", "list")]
    if path.startswith("/api/finance/invoices/") and path.endswith("/refunds") and method == "POST":
        return [("finance", "payment")]
    if path.startswith("/api/leads"):
        action = _method_action(method, path)
        if path.endswith("/transfer") or path.endswith("/promote-quick"):
            return [("leads", "edit")]
        if path == "/api/leads" and request.query_params.get("view") == "email-lookup":
            return [("imp_forms", "list")]
        if "/expiry-alerts/passport" in path:
            return [("passport_expiry", "list"), ("passport_expiry", "reminder")]
        if "/expiry-alerts/visa" in path:
            return [("visa_expiry", "list"), ("visa_expiry", "reminder")]
        if "/admission-services/" in path:
            return [("admissions", action)]
        if "/services/tra" in path:
            return [("tra", action)]
        if "/services/skill-assessment" in path:
            return [("skill_assessment", action)]
        requested_module = request.query_params.get("module")
        if requested_module in {"tra", "skill_assessment", "admissions"}:
            if path == "/api/leads" or _request_lead_matches_module(request, requested_module):
                return [(requested_module, action)]
            raise HTTPException(status_code=404, detail="The lead is not part of this module.")
        if path == "/api/leads" and request.query_params.get("view") == "admissions":
            return [("admissions", action)]
        return [("leads", action)]

    if path.startswith("/api/lead-forms"):
        return [("imp_forms", _method_action(method, path))]
    if path.startswith("/api/imp-forms/signings"):
        return [("imp_forms", _method_action(method, path))]
    if path.startswith("/api/client-leads"):
        return [("leads", _method_action(method, path))]

    if path == "/api/immigration/search":
        return [("client_portal", "list"), ("immigration", "list")]

    prefix_modules = (
        ("/api/dashboard", "dashboard"),
        ("/api/immigration", "immigration"),
        ("/api/cases", "immigration"),
        ("/api/appointments", "appointments"),
        ("/api/tasks", "tasks"),
        ("/api/announcements", "announcements"),
        ("/api/finance", "finance"),
        ("/api/vevo", "vevo"),
        ("/api/colleges", "colleges"),
        ("/api/eligibility-check", "eligibility_check"),
        ("/api/attendance", "attendance"),
        ("/api/eoi", "eoi"),
        ("/api/hr", "hr"),
        ("/api/agreements", "agreements"),
        ("/api/trash", "trash"),
        ("/api/audit-logs", "activity_logs"),
        ("/api/users", "team"),
    )
    for prefix, module in prefix_modules:
        if path == prefix or path.startswith(prefix + "/"):
            if prefix == "/api/hr" and path.startswith("/api/hr/attendance"):
                module = "attendance"
            return [(module, _method_action(method, path))]

    if path.startswith("/api/documents"):
        action = _method_action(method, path)
        if path.startswith("/api/documents/case/") or path.startswith("/api/documents/cases/"):
            return [("immigration", action), ("documents", action)]
        if "/agreements/" in path:
            return [("agreements", action)]
        requested_module = request.query_params.get("module")
        if requested_module in {"leads", "admissions", "skill_assessment", "tra"}:
            if requested_module == "leads" or _request_lead_matches_module(request, requested_module):
                return [(requested_module, action)]
            raise HTTPException(status_code=404, detail="The lead is not part of this module.")
        if "/download/" in path:
            lead_id = _requested_lead_id(request)
            if lead_id:
                lead = db.leads.find_one({"_id": ObjectId(lead_id)}, {"serviceType": 1, "preferredVisa": 1, "services": 1, "traDetails": 1, "skillsAssessmentBody": 1, "assessmentBody": 1, "mainAssessment": 1, "admissionCourse": 1, "admissionDeletedAt": 1, "admissionDetails": 1})
                if lead_matches_module(lead, "admissions"):
                    return [("admissions", action), ("documents", action)]
                if lead_matches_module(lead, "tra"):
                    return [("tra", action), ("documents", action)]
                if lead_matches_module(lead, "skill_assessment"):
                    return [("skill_assessment", action), ("documents", action)]
                return [("leads", action), ("documents", action)]
        return [("documents", action), ("leads", action), ("admissions", action), ("skill_assessment", action), ("tra", action)]
    if path.startswith("/api/activities"):
        action = _method_action(method, path)
        requested_module = request.query_params.get("module")
        if requested_module in {"leads", "admissions", "skill_assessment", "tra"}:
            if requested_module == "leads" or _request_lead_matches_module(request, requested_module):
                return [(requested_module, action)]
            raise HTTPException(status_code=404, detail="The lead is not part of this module.")
        return [("leads", action), ("admissions", action), ("skill_assessment", action), ("tra", action)]
    return []


def enforce_request_permission(request: Request, user: dict) -> None:
    """Check access-managed users against the API module and action."""
    if (not user.get("accessRoleId") and not user.get("individualPermissions")) or is_master_admin(user):
        return

    path = request.url.path.rstrip("/") or "/"
    path_parts = [part for part in path.split("/") if part]
    is_client_info_update = (
        len(path_parts) == 4
        and path_parts[:2] == ["api", "leads"]
        and path_parts[3] == "client-info"
    ) or (
        len(path_parts) == 6
        and path_parts[:2] == ["api", "leads"]
        and path_parts[3] == "services"
        and path_parts[4].isdigit()
        and path_parts[5] == "client-info"
    )
    if request.method.upper() == "PATCH" and is_client_info_update and ObjectId.is_valid(path_parts[2]):
        lead = db.leads.find_one({"_id": ObjectId(path_parts[2])}, {"ownerId": 1})
        if lead and (
            str(lead.get("ownerId") or "") == str(user.get("_id") or "")
            or str(user.get("role") or "").upper() == "CEO"
        ):
            return

    permissions = required_permissions(request)
    if permissions is None:
        return
    if not permissions:
        raise HTTPException(status_code=403, detail="No module access is configured for this request.")

    if any(user_has_permission(user, module, action) for module, action in permissions):
        return
    module, action = permissions[0]
    raise HTTPException(status_code=403, detail=f"Access denied: {module} {action} permission is required.")
