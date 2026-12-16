"""
Auth middleware: decode session cookie and get current user.
Also provides role-checking dependency helpers.
"""
from fastapi import Request, HTTPException, status, Depends
from utils.auth_utils import decode_access_token
from utils.db import db
from utils.permissions import enforce_request_permission
from utils.financial_year import parse_financial_year
from bson import ObjectId
from bson.errors import InvalidId


def get_current_user(request: Request):
    """Decode JWT session cookie and return the full user document."""
    token = request.cookies.get("pangaea_session")
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload")

    try:
        oid = ObjectId(user_id)
    except (InvalidId, TypeError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid user ID format in token")

    # Profile photos can be large base64 strings. They are served by dedicated
    # photo endpoints, so keep them (and authentication secrets) out of normal
    # API requests' user lookups.
    user = db.users.find_one(
        {"_id": oid},
        {"profilePhoto": 0, "passwordHash": 0, "totpSecret": 0},
    )

    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    # Check token version for revocation
    token_version = payload.get("tokenVersion", 1)
    user_token_version = user.get("tokenVersion", 1)
    if token_version != user_token_version:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token has been revoked/logged out")

    if not user.get("isActive", True):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is deactivated")

    requested_financial_year = str(request.headers.get("X-Financial-Year") or "").strip()
    if requested_financial_year:
        if requested_financial_year.casefold() == "all":
            user["financialYear"] = "all"
        elif parse_financial_year(requested_financial_year):
            user["financialYear"] = requested_financial_year
        else:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The selected financial year is invalid.")

    # A separate Master Admin login retains the same platform-level powers as
    # the CEO without changing the existing CEO account or its credentials.
    if user.get("role") == "MASTER_ADMIN":
        user["systemRole"] = "MASTER_ADMIN"
        user["role"] = "CEO"

    stored_branch_ids = user.get("branchIds") or []
    if not isinstance(stored_branch_ids, (list, tuple, set)):
        stored_branch_ids = []
    if not stored_branch_ids and user.get("branchId"):
        stored_branch_ids = [user["branchId"]]
    assigned_branch_ids = list(dict.fromkeys(str(value) for value in stored_branch_ids if value))
    assigned_branch_id = user.get("branchId")
    user["assignedBranchId"] = assigned_branch_id
    user["assignedBranchIds"] = assigned_branch_ids

    requested_branch_id = str(request.headers.get("X-Active-Branch") or "").strip()
    if requested_branch_id:
        if not ObjectId.is_valid(requested_branch_id):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The selected branch is invalid.")
        active_branch = db.branches.find_one({"_id": ObjectId(requested_branch_id), "isDeleted": {"$ne": True}}, {"_id": 1, "country": 1})
        if not active_branch:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="The selected branch is no longer available.")

        is_ceo = user.get("role") == "CEO"
        if assigned_branch_ids:
            allowed_branch = requested_branch_id in assigned_branch_ids
        elif is_ceo:
            allowed_branch = True
        else:
            assigned_country = str(user.get("country") or "").strip().casefold()
            branch_country = str(active_branch.get("country") or "").strip().casefold()
            allowed_branch = bool(assigned_country and assigned_country == branch_country and user.get("role") in {"DIRECTOR", "HR"})
            if user.get("accessRoleId") and assigned_country and assigned_country == branch_country:
                allowed_branch = True
        if not allowed_branch:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to the selected branch.")

        # Keep the stored assignment separate while allowing existing branch-aware
        # routes to read the effective branch for this request.
        user["activeBranchId"] = active_branch["_id"]
        user["branchId"] = active_branch["_id"]
        user["country"] = active_branch.get("country") or user.get("country")

    enforce_request_permission(request, user)

    return user


# ─── Role-Checking Dependencies ───────────────────────────────────────────────

def has_access_role(user: dict) -> bool:
    return bool(user.get("accessRoleId") or user.get("individualPermissions"))


def require_ceo(current_user=Depends(get_current_user)):
    """Only CEO can access this endpoint."""
    if current_user["role"] != "CEO" and not has_access_role(current_user):
        raise HTTPException(status_code=403, detail="CEO access required")
    return current_user


def require_ceo_or_director(current_user=Depends(get_current_user)):
    """CEO or Director can access this endpoint."""
    if current_user["role"] not in ("CEO", "DIRECTOR") and not has_access_role(current_user):
        raise HTTPException(status_code=403, detail="Director or CEO access required")
    return current_user


def require_lead_edit_permission(current_user=Depends(get_current_user)):
    """Branch Admins cannot edit leads."""
    if current_user["role"] == "BRANCH_ADMIN" and not has_access_role(current_user):
        raise HTTPException(status_code=403, detail="Branch Admins do not have permission to edit leads")
    return current_user


# ─── Scoping Helpers (used in route handlers) ─────────────────────────────────

def get_personal_lead_query(current_user: dict) -> dict:
    user_id = current_user["_id"]
    ids = [ObjectId(str(user_id)), str(user_id)]
    # Earlier quick transfers logged a lead ID before shared access was stored.
    historical_ids = db.activities.distinct("leadId", {
        "action": "LEAD_TRANSFER",
        "$or": [{"sourceUserId": {"$in": ids}}, {"performedBy": {"$in": ids}}],
        "leadId": {"$ne": None},
    })
    return {"$or": [
        {"ownerId": {"$in": ids}}, {"sharedUserIds": {"$in": ids}},
        {"_id": {"$in": historical_ids}},
    ]}


def get_lead_scope_query(current_user: dict) -> dict:
    """Enforce branch permissions within the user's profile country."""
    role = current_user.get("role")
    branch_id = current_user.get("branchId")

    active_branch_id = current_user.get("activeBranchId")
    if active_branch_id:
        ids = [ObjectId(str(active_branch_id)), str(active_branch_id)]
        return {"$or": [
            {"branchId": {"$in": ids}},
            {"sharedBranchIds": {"$in": ids}},
        ]}

    if role == "CEO":
        return {}
    personal = get_personal_lead_query(current_user)
    scope = personal

    if role in ("DIRECTOR", "BRANCH_ADMIN", "ADMIN") and branch_id:
        ids = [ObjectId(str(branch_id)), str(branch_id)]
        scope = {"$or": [personal, {"branchId": {"$in": ids}},
                         {"sharedBranchIds": {"$in": ids}}]}

    # Legacy directors without a branch assignment retain their country-wide scope.
    elif role == "DIRECTOR" and current_user.get("country"):
        branch_ids = [
            branch["_id"]
            for branch in db.branches.find({"country": current_user["country"]}, {"_id": 1})
        ]
        scope = {"$or": [personal, {"branchId": {"$in": branch_ids}},
                         {"sharedBranchIds": {"$in": branch_ids}}]}

    country = (current_user.get("country") or "").strip().casefold()
    if country:
        # A shared owner or historical transfer must not bypass the profile region.
        # Use branch geography, never the applicant's address or visa destination.
        country_branch_ids = []
        for branch in db.branches.find({}, {"_id": 1, "country": 1}):
            if (branch.get("country") or "").strip().casefold() == country:
                country_branch_ids.extend([branch["_id"], str(branch["_id"])])
        scope = {"$and": [scope, {"branchId": {"$in": country_branch_ids}}]}

    return scope
