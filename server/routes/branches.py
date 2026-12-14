"""
Branches route — scoped by role:
  CEO → sees all branches globally
  Director → sees branches in their country only
  Branch Admin → sees only their own branch
"""
import re
from fastapi import APIRouter, Depends, HTTPException
from bson import ObjectId
from datetime import datetime, timezone

from utils.db import db
from middleware.auth import get_current_user
from utils.permissions import user_has_permission
from models.schemas import BranchCreate
from utils.trash import archive_record

router = APIRouter(prefix="/api/meta/branches", tags=["branches"])


def _serialize_branch(branch: dict) -> dict:
    branch["_id"] = str(branch["_id"])
    if branch.get("createdBy"):
        branch["createdBy"] = str(branch["createdBy"])
    return branch


def _can_transfer_to_branch(current_user: dict, branch: dict) -> bool:
    role = current_user.get("role")
    if role in ("CEO", "MASTER_ADMIN"):
        return True

    assigned_ids = current_user.get("assignedBranchIds") or []
    if not assigned_ids and current_user.get("branchId"):
        assigned_ids = [current_user["branchId"]]
    assigned_ids = {str(value) for value in assigned_ids if value}
    branch_id = str(branch.get("_id") or "")

    if role == "DIRECTOR":
        if assigned_ids:
            return branch_id in assigned_ids
        return str(branch.get("country") or "").strip().casefold() == str(current_user.get("country") or "").strip().casefold()
    if assigned_ids:
        return branch_id in assigned_ids
    if current_user.get("accessRoleId") and current_user.get("country"):
        return str(branch.get("country") or "").strip().casefold() == str(current_user.get("country") or "").strip().casefold()
    return True


def _ensure_custom_branch_scope(current_user: dict, branch: dict = None, country: str = None) -> None:
    """Limit custom branch permissions to branches/countries assigned to the login."""
    if not current_user.get("accessRoleId") or current_user.get("role") in ("CEO", "MASTER_ADMIN"):
        return

    assigned_ids = current_user.get("assignedBranchIds") or []
    if not isinstance(assigned_ids, (list, tuple, set)):
        assigned_ids = []
    if current_user.get("branchId"):
        assigned_ids = [*assigned_ids, current_user["branchId"]]
    assigned_ids = {str(value) for value in assigned_ids if value}

    if branch is not None:
        if assigned_ids and str(branch.get("_id") or "") in assigned_ids:
            return
        user_country = str(current_user.get("country") or "").strip().casefold()
        branch_country = str(branch.get("country") or "").strip().casefold()
        if not assigned_ids and user_country and branch_country == user_country:
            return
        raise HTTPException(status_code=403, detail="You can only manage branches in your assigned scope.")

    allowed_countries = {str(current_user.get("country") or "").strip().casefold()} - {""}
    for branch_id in assigned_ids:
        if ObjectId.is_valid(branch_id):
            assigned_branch = db.branches.find_one({"_id": ObjectId(branch_id)}, {"country": 1})
            if assigned_branch and assigned_branch.get("country"):
                allowed_countries.add(str(assigned_branch["country"]).strip().casefold())
    requested_country = str(country or "").strip().casefold()
    if not requested_country or requested_country not in allowed_countries:
        raise HTTPException(status_code=403, detail="You can only create branches in your assigned country.")


@router.get("")
def get_branches(scope: str = "", current_user=Depends(get_current_user)):
    """Returns branches scoped to the user's role."""
    role = current_user["role"]

    if scope == "lead-transfer":
        if not user_has_permission(current_user, "leads", "edit"):
            raise HTTPException(status_code=403, detail="Lead edit permission is required to transfer leads.")
        cursor = db.branches.find({"isDeleted": {"$ne": True}}).sort([("country", 1), ("name", 1)])
        return [
            {
                **_serialize_branch(branch),
                "canReceiveLeadTransfer": _can_transfer_to_branch(current_user, branch),
            }
            for branch in cursor
        ]
    if scope:
        raise HTTPException(status_code=400, detail="Unknown branch list scope.")

    if role in ("CEO", "MASTER_ADMIN"):
        cursor = db.branches.find({"isDeleted": {"$ne": True}}).sort([("country", 1), ("name", 1)])
    elif current_user.get("assignedBranchIds"):
        assigned_ids = []
        for value in current_user["assignedBranchIds"]:
            assigned_ids.append(value)
            if ObjectId.is_valid(value):
                assigned_ids.append(ObjectId(value))
        cursor = db.branches.find({"_id": {"$in": assigned_ids}, "isDeleted": {"$ne": True}}).sort("name", 1)
    elif role == "DIRECTOR":
        branch_id = current_user.get("assignedBranchId", current_user.get("branchId"))
        if branch_id:
            try:
                cursor = db.branches.find({"_id": ObjectId(branch_id)})
            except Exception:
                cursor = db.branches.find({"_id": branch_id})
        else:
            cursor = db.branches.find({"country": current_user.get("country")}).sort("name", 1)
    elif role == "HR":
        branch_id = current_user.get("assignedBranchId", current_user.get("branchId"))
        if branch_id:
            try:
                cursor = db.branches.find({"_id": ObjectId(branch_id)})
            except Exception:
                cursor = db.branches.find({"_id": branch_id})
        elif current_user.get("country"):
            cursor = db.branches.find({"country": current_user.get("country")}).sort("name", 1)
        else:
            cursor = db.branches.find().sort("country", 1)
    elif role in ("BRANCH_ADMIN", "ADMIN"):
        branch_id = current_user.get("assignedBranchId", current_user.get("branchId"))
        if branch_id:
            try:
                cursor = db.branches.find({"_id": ObjectId(branch_id)})
            except Exception:
                cursor = db.branches.find({"_id": branch_id})
        else:
            return []
    elif current_user.get("accessRoleId") and current_user.get("country"):
        cursor = db.branches.find({"country": current_user["country"]}).sort("name", 1)
    else:
        cursor = db.branches.find({"_id": {"$exists": False}})

    branches = []
    for b in cursor:
        branches.append(_serialize_branch(b))
    return branches


@router.post("")
def create_branch(branch: BranchCreate, current_user=Depends(get_current_user)):
    """
    CEO → can create branch in any country
    Director → can only create branch in their own country
    Branch Admin → no access
    """
    if current_user["role"] not in ("CEO", "DIRECTOR") and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Only CEOs and Directors can create branches")

    if not branch.country:
        raise HTTPException(status_code=400, detail="Country is required when creating a branch")

    _ensure_custom_branch_scope(current_user, country=branch.country)

    # Directors can only create branches in their own country
    if current_user["role"] == "DIRECTOR":
        if branch.country != current_user.get("country"):
            raise HTTPException(status_code=403, detail="Directors can only create branches in their own country")

    doc = branch.model_dump()
    for field in ("name", "country", "city", "state", "area"):
        if doc.get(field):
            doc[field] = doc[field].strip()
    if not doc["name"] or not doc["country"] or not doc["city"]:
        raise HTTPException(status_code=400, detail="Branch name, country, and city are required")

    duplicate = db.branches.find_one({
        "name": {"$regex": f"^{re.escape(doc['name'])}$", "$options": "i"},
        "country": {"$regex": f"^{re.escape(doc['country'])}$", "$options": "i"},
        "city": {"$regex": f"^{re.escape(doc['city'])}$", "$options": "i"},
    })
    if duplicate:
        raise HTTPException(status_code=409, detail="A branch with this name already exists in this city")

    doc["createdAt"] = datetime.now(timezone.utc)
    doc["createdBy"] = current_user["_id"]

    result = db.branches.insert_one(doc)
    doc["_id"] = result.inserted_id
    return {"branch": _serialize_branch(doc), "message": "Branch created successfully"}


@router.get("/{branch_id}")
def get_branch(branch_id: str, current_user=Depends(get_current_user)):
    branch = db.branches.find_one({"_id": ObjectId(branch_id)})
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")
    _ensure_custom_branch_scope(current_user, branch=branch)
    return _serialize_branch(branch)


@router.delete("/{branch_id}")
def delete_branch(branch_id: str, current_user=Depends(get_current_user)):
    """Only the CEO can delete an unused branch."""
    if current_user["role"] != "CEO" and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Only CEO can delete branches")

    try:
        oid = ObjectId(branch_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid branch ID")

    branch = db.branches.find_one({"_id": oid})
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")

    _ensure_custom_branch_scope(current_user, branch=branch)

    # Safety check: do not delete if users are assigned to this branch
    assigned_users = db.users.count_documents({"$or": [
        {"branchId": {"$in": [oid, str(oid)]}},
        {"branchIds": {"$in": [oid, str(oid)]}},
    ]})
    if assigned_users > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete branch — {assigned_users} user(s) are still assigned to it. Reassign them first."
        )

    archive_record("branches", branch, "Branches", "Branch", current_user, branch.get("name") or str(oid))
    return {"message": "Branch moved to Trash"}



@router.put("/{branch_id}")
def update_branch(branch_id: str, branch: BranchCreate, current_user=Depends(get_current_user)):
    if current_user["role"] not in ("CEO", "DIRECTOR") and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Only CEOs and Directors can edit branches")
    try:
        oid = ObjectId(branch_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid branch ID")
    existing = db.branches.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=404, detail="Branch not found")
    _ensure_custom_branch_scope(current_user, branch=existing)
    doc = {key: value.strip() if isinstance(value, str) else value for key, value in branch.model_dump().items()}
    if not all(doc.get(key) for key in ("name", "country", "city")):
        raise HTTPException(status_code=400, detail="Branch name, country, and city are required")
    _ensure_custom_branch_scope(current_user, country=doc["country"])
    if current_user["role"] == "DIRECTOR" and (
        existing.get("country") != current_user.get("country") or doc["country"] != current_user.get("country")
    ):
        raise HTTPException(status_code=403, detail="Directors can only edit branches in their own country")
    duplicate = db.branches.find_one({
        "_id": {"$ne": oid},
        **{key: {"$regex": "^" + re.escape(doc[key]) + "$", "$options": "i"} for key in ("name", "country", "city")},
    })
    if duplicate:
        raise HTTPException(status_code=409, detail="A branch with this name already exists in this city")
    if doc["country"] != existing.get("country") and db.users.count_documents({"$or": [
        {"branchId": {"$in": [oid, str(oid)]}},
        {"branchIds": {"$in": [oid, str(oid)]}},
    ]}):
        raise HTTPException(status_code=400, detail="Reassign this branch's users before changing its country")
    doc["updatedAt"] = datetime.now(timezone.utc)
    db.branches.update_one({"_id": oid}, {"$set": doc})
    return {"branch": _serialize_branch({**existing, **doc}), "message": "Branch updated successfully"}
