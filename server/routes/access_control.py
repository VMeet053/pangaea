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
    country: str | None = None
    masterAdmin: bool = False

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
    branchId: str | None = None
    country: str | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)
    isActive: bool | None = None
    masterAdmin: bool = False

    @field_validator("password")
    @classmethod
    def password_strength(cls, value):
        if value is not None:
            if not any(character.isupper() for character in value):
                raise ValueError("Password must contain at least one uppercase letter.")
            if not any(character.isdigit() for character in value):
                raise ValueError("Password must contain at least one digit.")
        return value


class AccessUserPermissions(BaseModel):
    permissions: dict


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


def _resolve_scope(base_role, branch_id, country):
    branch = None
    if branch_id:
        if not ObjectId.is_valid(branch_id):
            raise HTTPException(status_code=400, detail="Choose a valid branch.")
        branch = db.branches.find_one({"_id": ObjectId(branch_id)}, {"name": 1, "country": 1})
        if not branch:
            raise HTTPException(status_code=404, detail="Branch not found.")

    if base_role in {"DIRECTOR", "BRANCH_ADMIN", "ADMIN"} and not branch:
        raise HTTPException(status_code=400, detail="A branch is required for this role.")
    if branch:
        branch_country = branch.get("country")
        if country and branch_country and country != branch_country:
            raise HTTPException(status_code=400, detail="Branch country does not match the selected country.")
        country = branch_country or country
    return ObjectId(branch_id) if branch_id else None, country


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
    return [_serialize_role(role) for role in db.accessRoles.find({}).sort("name", 1)]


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
        "accessRoleName": 1, "permissions": 1, "isActive": 1, "branchId": 1, "country": 1, "createdAt": 1,
    }
    users = []
    for user in db.users.find({}, projection).sort("createdAt", -1):
        users.append({
            "_id": str(user["_id"]),
            "name": user.get("name", ""),
            "email": user.get("email", ""),
            "role": user.get("role", ""),
            "roleName": "Master Admin" if user.get("role") == "MASTER_ADMIN" else user.get("accessRoleName") or user.get("role", ""),
            "accessRoleId": str(user["accessRoleId"]) if user.get("accessRoleId") else "",
            "isActive": user.get("isActive", True),
            "country": user.get("country"),
            "branchId": str(user["branchId"]) if user.get("branchId") else "",
            "permissions": user.get("permissions", {}),
        })
    return users


@router.post("/users")
def create_access_user(payload: AccessUserCreate, current_user=Depends(get_current_user)):
    _require_master_admin(current_user)
    if db.users.find_one({"email": payload.email}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    now = datetime.now(timezone.utc)
    if payload.masterAdmin:
        new_user = {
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
        result = db.users.insert_one(new_user)
        return {"message": "Master Admin account created.", "userId": str(result.inserted_id)}

    if not payload.roleId:
        raise HTTPException(status_code=400, detail="Choose an access role.")
    role = _role_document(payload.roleId)
    if role.get("baseRole") not in BASE_ROLES:
        raise HTTPException(status_code=400, detail="The selected access role is not valid.")
    branch_id, country = _resolve_scope(role["baseRole"], payload.branchId, payload.country)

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
    result = db.users.insert_one(new_user)
    return {"message": "Account created with the selected access role.", "userId": str(result.inserted_id)}


@router.patch("/users/{user_id}")
def update_access_user(user_id: str, payload: AccessUserUpdate, current_user=Depends(get_current_user)):
    _require_master_admin(current_user)
    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=404, detail="User not found.")
    target_id = ObjectId(user_id)
    target = db.users.find_one({"_id": target_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target_id == current_user["_id"]:
        raise HTTPException(status_code=400, detail="Manage your own account from Profile.")

    if target.get("role") == "CEO":
        raise HTTPException(status_code=403, detail="The CEO account is managed separately.")

    updates = {"updatedAt": datetime.now(timezone.utc)}
    unset = {}
    if payload.masterAdmin:
        updates.update({"role": "MASTER_ADMIN", "systemRole": "MASTER_ADMIN", "branchId": None, "country": None})
        for field in ("accessRoleId", "accessRoleName", "permissions"):
            unset[field] = ""
    elif payload.roleId:
        role = _role_document(payload.roleId)
        if role.get("baseRole") not in BASE_ROLES:
            raise HTTPException(status_code=400, detail="The selected access role is not valid.")
        current_branch = payload.branchId or str(target.get("branchId") or "")
        branch_id, country = _resolve_scope(role["baseRole"], current_branch, payload.country or target.get("country"))
        updates.update({
            "role": role["baseRole"],
            "accessRoleId": role["_id"],
            "accessRoleName": role["name"],
            "permissions": role.get("permissions", {}),
            "branchId": branch_id,
            "country": country,
        })
        unset["systemRole"] = ""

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


@router.patch("/users/{user_id}/permissions")
def update_user_permissions(user_id: str, payload: AccessUserPermissions, current_user=Depends(get_current_user)):
    _require_master_admin(current_user)
    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=404, detail="User not found.")

    target_id = ObjectId(user_id)
    target = db.users.find_one({"_id": target_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target_id == current_user["_id"]:
        raise HTTPException(status_code=400, detail="Manage your own account from Profile.")
    if target.get("role") in {"CEO", "MASTER_ADMIN"} or target.get("systemRole") == "MASTER_ADMIN":
        raise HTTPException(status_code=403, detail="This account's access is managed separately.")

    base_role = target.get("role")
    if base_role not in BASE_ROLES:
        raise HTTPException(status_code=400, detail="This user does not have a supported account role.")
    permissions = normalize_permissions(payload.permissions)
    now = datetime.now(timezone.utc)
    existing_role = None
    current_role_id = target.get("accessRoleId")
    if isinstance(current_role_id, ObjectId):
        existing_role = db.accessRoles.find_one({"_id": current_role_id})

    current_role_users = db.users.count_documents({"accessRoleId": current_role_id}) if current_role_id else 0
    role_is_individual = bool(
        existing_role
        and (
            existing_role.get("ownerUserId") == target_id
            or (current_role_users <= 1 and "individual access" in str(existing_role.get("name", "")).casefold())
        )
    )
    if role_is_individual:
        role_id = existing_role["_id"]
        role_name = existing_role.get("name") or f"{target.get('name') or target.get('email', 'User')} - Individual access"
        db.accessRoles.update_one({"_id": role_id}, {"$set": {
            "baseRole": base_role,
            "permissions": permissions,
            "ownerUserId": target_id,
            "updatedAt": now,
        }})
    else:
        user_label = str(target.get("name") or target.get("email") or "User").strip()
        suffix = f" - Individual access ({str(target_id)[-6:]})"
        role_name = f"{user_label[:max(2, 60 - len(suffix))]}{suffix}"
        role_id = db.accessRoles.insert_one({
            "name": role_name,
            "baseRole": base_role,
            "permissions": permissions,
            "ownerUserId": target_id,
            "createdAt": now,
            "updatedAt": now,
        }).inserted_id

    db.users.update_one({"_id": target_id}, {"$set": {
        "accessRoleId": role_id,
        "accessRoleName": role_name,
        "permissions": permissions,
        "updatedAt": now,
    }})
    return {"message": "Individual permissions saved for this user.", "userId": str(target_id), "accessRoleId": str(role_id)}
