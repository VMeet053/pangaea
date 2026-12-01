"""Master Admin role templates and permission assignment."""

from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from middleware.auth import get_current_user
from models.schemas import _validate_email
from utils.auth_utils import hash_password
from utils.db import db
from utils.permissions import BASE_ROLES, is_separate_master_admin, normalize_permissions


router = APIRouter(prefix="/api/access-control", tags=["access-control"])


class AccessRolePayload(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    baseRole: str
    permissions: dict

    @field_validator("name")
    @classmethod
    def clean_name(cls, value):
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Role name must contain at least 2 characters.")
        return value


class AccessUserCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str
    password: str = Field(min_length=8, max_length=128)
    roleId: str | None = None
    branchId: str | None = None
    branchIds: list[str] | None = None
    country: str | None = None

    @field_validator("email")
    @classmethod
    def clean_email(cls, value):
        return _validate_email(value)

    @field_validator("password")
    @classmethod
    def password_strength(cls, value):
        if not any(character.isupper() for character in value):
            raise ValueError("Password must contain at least one uppercase letter.")
        if not any(character.isdigit() for character in value):
            raise ValueError("Password must contain at least one digit.")
        return value


class AccessUserUpdate(BaseModel):
    roleId: str | None = None
    permissions: dict | None = None
    branchId: str | None = None
    branchIds: list[str] | None = None
    country: str | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)
    isActive: bool | None = None

    @field_validator("password")
    @classmethod
    def password_strength(cls, value):
        if value is not None:
            if not any(character.isupper() for character in value):
                raise ValueError("Password must contain at least one uppercase letter.")
            if not any(character.isdigit() for character in value):
                raise ValueError("Password must contain at least one digit.")
        return value


def _require_master_admin(user):
    if not is_separate_master_admin(user):
        raise HTTPException(status_code=403, detail="Master Admin access is required.")


def _require_ceo_bootstrap(user):
    if user.get("role") != "CEO" or is_separate_master_admin(user):
        raise HTTPException(status_code=403, detail="Only the existing CEO can set up the first Master Admin login.")


def _master_admin_exists():
    return db.users.find_one({"$or": [{"role": "MASTER_ADMIN"}, {"systemRole": "MASTER_ADMIN"}]}, {"_id": 1}) is not None


def _role_document(role_id: str):
    if not ObjectId.is_valid(role_id or ""):
        raise HTTPException(status_code=400, detail="Choose a valid access role.")
    role = db.accessRoles.find_one({"_id": ObjectId(role_id)})
    if not role:
        raise HTTPException(status_code=404, detail="Access role not found.")
    return role


def _serialize_role(role):
    return {
        "_id": str(role["_id"]),
        "name": role.get("name", ""),
        "baseRole": role.get("baseRole", "BRANCH_ADMIN"),
        "permissions": role.get("permissions", {}),
        "assignedUsers": db.users.count_documents({"accessRoleId": role["_id"]}),
        "updatedAt": role.get("updatedAt").isoformat() if role.get("updatedAt") else None,
    }


def _validate_role_payload(payload):
    if payload.baseRole not in BASE_ROLES:
        raise HTTPException(status_code=400, detail="Choose an allowed base role.")
    return normalize_permissions(payload.permissions)


def _resolve_branch_scope(base_role, branch_ids, country):
    resolved = []
    branches = []
    seen = set()
    for branch_id in branch_ids or []:
        branch_id = str(branch_id or "").strip()
        if not branch_id or branch_id in seen:
            continue
        if not ObjectId.is_valid(branch_id):
            raise HTTPException(status_code=400, detail="Choose valid branches.")
        branch = db.branches.find_one({"_id": ObjectId(branch_id), "isDeleted": {"$ne": True}}, {"name": 1, "country": 1})
        if not branch:
            raise HTTPException(status_code=404, detail="A selected branch was not found.")
        seen.add(branch_id)
        resolved.append(branch["_id"])
        branches.append(branch)

    if base_role in {"DIRECTOR", "BRANCH_ADMIN", "ADMIN"} and not branches:
        raise HTTPException(status_code=400, detail="A branch is required for this role.")
    countries = {str(branch.get("country") or "").strip() for branch in branches if branch.get("country")}
    if len(branches) == 1:
        branch_country = branches[0].get("country")
        if country and branch_country and country.casefold() != branch_country.casefold():
            raise HTTPException(status_code=400, detail="Branch country does not match the selected country.")
        country = branch_country or country
    elif len(countries) == 1:
        country = next(iter(countries))
    elif len(countries) > 1:
        country = None
    return resolved, country


def _resolve_scope(base_role, branch_id, country):
    branch_ids, country = _resolve_branch_scope(base_role, [branch_id] if branch_id else [], country)
    return (branch_ids[0] if branch_ids else None), country


@router.get("/bootstrap-status")
def master_admin_bootstrap_status(current_user=Depends(get_current_user)):
    _require_ceo_bootstrap(current_user)
    return {"available": not _master_admin_exists()}


@router.post("/bootstrap-master-admin")
def bootstrap_master_admin(payload: AccessUserCreate, current_user=Depends(get_current_user)):
    _require_ceo_bootstrap(current_user)
    if _master_admin_exists():
        raise HTTPException(status_code=409, detail="A separate Master Admin login is already configured.")
    if db.users.find_one({"email": payload.email}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    now = datetime.now(timezone.utc)
    user = {
        "email": payload.email,
        "name": payload.name.strip(),
        "passwordHash": hash_password(payload.password),
        "googleId": None,
        "role": "MASTER_ADMIN",
        "systemRole": "MASTER_ADMIN",
        "country": None,
        "branchId": None,
        "createdBy": current_user["_id"],
        "emailVerifiedAt": now,
        "isActive": True,
        "totpEnabled": False,
        "totpSecret": None,
        "tokenVersion": 1,
        "createdAt": now,
        "updatedAt": now,
    }
    result = db.users.insert_one(user)
    return {"message": "Separate Master Admin login created.", "userId": str(result.inserted_id)}


@router.get("/roles")
def list_access_roles(current_user=Depends(get_current_user)):
    _require_master_admin(current_user)
    return [_serialize_role(role) for role in db.accessRoles.find({"isUserSpecific": {"$ne": True}}).sort("name", 1)]


@router.post("/roles")
def create_access_role(payload: AccessRolePayload, current_user=Depends(get_current_user)):
    _require_master_admin(current_user)
    permissions = _validate_role_payload(payload)
    for existing in db.accessRoles.find({}, {"name": 1}):
        if (existing.get("name") or "").casefold() == payload.name.casefold():
            raise HTTPException(status_code=409, detail="An access role with this name already exists.")

    now = datetime.now(timezone.utc)
    role = {
        "name": payload.name,
        "baseRole": payload.baseRole,
        "permissions": permissions,
        "createdBy": current_user["_id"],
        "createdAt": now,
        "updatedAt": now,
    }
    role["_id"] = db.accessRoles.insert_one(role).inserted_id
    return _serialize_role(role)


@router.put("/roles/{role_id}")
def update_access_role(role_id: str, payload: AccessRolePayload, current_user=Depends(get_current_user)):
    _require_master_admin(current_user)
    role = _role_document(role_id)
    permissions = _validate_role_payload(payload)
    if payload.baseRole in {"DIRECTOR", "BRANCH_ADMIN", "ADMIN"}:
        missing_branch = db.users.find_one({"accessRoleId": role["_id"], "$or": [
            {"branchId": {"$exists": False}}, {"branchId": None}, {"branchId": ""},
        ]}, {"_id": 1})
        if missing_branch:
            raise HTTPException(status_code=400, detail="Assign a branch to every user on this role before requiring branch scope.")
    for existing in db.accessRoles.find({"_id": {"$ne": role["_id"]}}, {"name": 1}):
        if (existing.get("name") or "").casefold() == payload.name.casefold():
            raise HTTPException(status_code=409, detail="An access role with this name already exists.")

    now = datetime.now(timezone.utc)
    db.accessRoles.update_one({"_id": role["_id"]}, {"$set": {
        "name": payload.name,
        "baseRole": payload.baseRole,
        "permissions": permissions,
        "updatedAt": now,
    }})
    db.users.update_many({"accessRoleId": role["_id"]}, {"$set": {
        "role": payload.baseRole,
        "accessRoleName": payload.name,
        "permissions": permissions,
        "updatedAt": now,
    }})
    return _serialize_role({**role, "name": payload.name, "baseRole": payload.baseRole, "permissions": permissions, "updatedAt": now})


@router.delete("/roles/{role_id}")
def delete_access_role(role_id: str, current_user=Depends(get_current_user)):
    _require_master_admin(current_user)
    role = _role_document(role_id)
    if db.users.count_documents({"accessRoleId": role["_id"]}):
        raise HTTPException(status_code=409, detail="Move users to another role before deleting this role.")
    db.accessRoles.delete_one({"_id": role["_id"]})
    return {"message": "Access role deleted."}


@router.get("/users")
def list_access_users(current_user=Depends(get_current_user)):
    _require_master_admin(current_user)
    projection = {
        "name": 1, "email": 1, "role": 1, "systemRole": 1, "accessRoleId": 1,
        "accessRoleName": 1, "permissions": 1, "isActive": 1, "branchId": 1, "branchIds": 1, "country": 1, "createdAt": 1,
    }
    users = []
    for user in db.users.find({}, projection).sort("createdAt", -1):
        assigned_role = db.accessRoles.find_one({"_id": user.get("accessRoleId")}, {"isUserSpecific": 1}) if user.get("accessRoleId") else None
        is_user_specific = bool(assigned_role and assigned_role.get("isUserSpecific"))
        access_role_name = "Individual access" if is_user_specific else user.get("accessRoleName")
        users.append({
            "_id": str(user["_id"]),
            "name": user.get("name", ""),
            "email": user.get("email", ""),
            "role": user.get("role", ""),
            "roleName": "Master Admin" if user.get("role") == "MASTER_ADMIN" else access_role_name or user.get("role", ""),
            "accessRoleName": access_role_name,
            "accessRoleId": str(user["accessRoleId"]) if user.get("accessRoleId") and not is_user_specific else "",
            "hasIndividualAccess": is_user_specific,
            "isActive": user.get("isActive", True),
            "country": user.get("country"),
            "branchId": str(user["branchId"]) if user.get("branchId") else "",
            "branchIds": [str(value) for value in user.get("branchIds", [])] if isinstance(user.get("branchIds"), list) else ([str(user["branchId"])] if user.get("branchId") else []),
            "permissions": user.get("permissions", {}),
        })
    return users


@router.post("/users")
def create_access_user(payload: AccessUserCreate, current_user=Depends(get_current_user)):
    _require_master_admin(current_user)
    if db.users.find_one({"email": payload.email}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    now = datetime.now(timezone.utc)
    if not payload.roleId:
        raise HTTPException(status_code=400, detail="Choose an access role.")
    role = _role_document(payload.roleId)
    if role.get("baseRole") not in BASE_ROLES:
        raise HTTPException(status_code=400, detail="The selected access role is not valid.")
    requested_branch_ids = payload.branchIds if payload.branchIds is not None else ([payload.branchId] if payload.branchId else [])
    branch_ids, country = _resolve_branch_scope(role["baseRole"], requested_branch_ids, payload.country)
    if payload.branchIds is not None and not branch_ids:
        raise HTTPException(status_code=400, detail="Assign at least one valid branch to this user.")
    branch_id = branch_ids[0] if branch_ids else None

    new_user = {
        "email": payload.email,
        "name": payload.name.strip(),
        "passwordHash": hash_password(payload.password),
        "googleId": None,
        "role": role["baseRole"],
        "accessRoleId": role["_id"],
        "accessRoleName": role["name"],
        "permissions": role.get("permissions", {}),
        "country": country,
        "branchId": branch_id,
        "createdBy": current_user["_id"],
        "emailVerifiedAt": now,
        "isActive": True,
        "totpEnabled": False,
        "totpSecret": None,
        "tokenVersion": 1,
        "createdAt": now,
        "updatedAt": now,
    }
    if payload.branchIds is not None or payload.branchId:
        new_user["branchIds"] = branch_ids
    result = db.users.insert_one(new_user)
    return {"message": "Account created with the selected access role.", "userId": str(result.inserted_id)}


@router.patch("/users/{user_id}")
def update_access_user(user_id: str, payload: AccessUserUpdate, current_user=Depends(get_current_user)):
    _require_master_admin(current_user)
    if payload.branchIds is not None and not payload.branchIds:
        raise HTTPException(status_code=400, detail="Assign at least one branch to this user.")
    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=404, detail="User not found.")
    target_id = ObjectId(user_id)
    target = db.users.find_one({"_id": target_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target_id == current_user["_id"]:
        raise HTTPException(status_code=400, detail="Manage your own account from Profile.")

    if target.get("role") in {"CEO", "MASTER_ADMIN"} or target.get("systemRole") == "MASTER_ADMIN":
        raise HTTPException(status_code=403, detail="System administrator accounts are managed separately.")

    updates = {"updatedAt": datetime.now(timezone.utc)}
    unset = {}
    if payload.roleId:
        role = _role_document(payload.roleId)
        if role.get("baseRole") not in BASE_ROLES:
            raise HTTPException(status_code=400, detail="The selected access role is not valid.")
        if payload.branchIds is not None:
            requested_branch_ids = payload.branchIds
        elif payload.branchId:
            requested_branch_ids = [payload.branchId]
        elif isinstance(target.get("branchIds"), list):
            requested_branch_ids = target["branchIds"]
        else:
            requested_branch_ids = [str(target["branchId"])] if target.get("branchId") else []
        branch_ids, country = _resolve_branch_scope(role["baseRole"], requested_branch_ids, payload.country)
        if payload.branchIds is not None and not branch_ids:
            raise HTTPException(status_code=400, detail="Assign at least one valid branch to this user.")
        updates.update({
            "role": role["baseRole"],
            "accessRoleId": role["_id"],
            "accessRoleName": role["name"],
            "permissions": role.get("permissions", {}),
            "branchId": branch_ids[0] if branch_ids else None,
            "branchIds": branch_ids,
            "country": country,
        })
        unset["systemRole"] = ""
    elif payload.branchIds is not None or payload.branchId is not None:
        requested_branch_ids = payload.branchIds if payload.branchIds is not None else ([payload.branchId] if payload.branchId else [])
        branch_ids, country = _resolve_branch_scope(target.get("role") or "", requested_branch_ids, payload.country)
        if not branch_ids:
            raise HTTPException(status_code=400, detail="Assign at least one valid branch to this user.")
        updates.update({
            "branchId": branch_ids[0] if branch_ids else None,
            "branchIds": branch_ids,
            "country": country,
        })

    if payload.permissions is not None:
        permissions = normalize_permissions(payload.permissions)
        personal_role = db.accessRoles.find_one({"assignedUserId": target_id, "isUserSpecific": True})
        now = datetime.now(timezone.utc)
        role_base = target.get("role") if target.get("role") in BASE_ROLES else "BRANCH_ADMIN"
        if personal_role:
            db.accessRoles.update_one({"_id": personal_role["_id"]}, {"$set": {
                "name": f"{target.get('name') or target.get('email')} · Individual access",
                "baseRole": role_base,
                "permissions": permissions,
                "updatedAt": now,
            }})
            access_role_id = personal_role["_id"]
        else:
            personal_role = {
                "name": f"{target.get('name') or target.get('email')} · Individual access",
                "baseRole": role_base,
                "permissions": permissions,
                "assignedUserId": target_id,
                "isUserSpecific": True,
                "createdBy": current_user["_id"],
                "createdAt": now,
                "updatedAt": now,
            }
            access_role_id = db.accessRoles.insert_one(personal_role).inserted_id
        updates.update({
            "accessRoleId": access_role_id,
            "accessRoleName": "Individual access",
            "permissions": permissions,
        })
        unset.pop("accessRoleId", None)

    if payload.isActive is not None:
        updates["isActive"] = payload.isActive
    if payload.password:
        updates["passwordHash"] = hash_password(payload.password)
        updates["tokenVersion"] = int(target.get("tokenVersion", 1)) + 1

    update = {"$set": updates}
    if unset:
        update["$unset"] = unset
    db.users.update_one({"_id": target_id}, update)
    return {"message": "Account access updated."}
