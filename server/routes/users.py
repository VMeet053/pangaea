"""
Users route — scoped by role:
  CEO          → sees all users
  DIRECTOR     → sees Branch Admins in their country
  BRANCH_ADMIN → no access
"""
import base64
import binascii
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response
from bson import ObjectId
from bson.errors import InvalidId
from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query
from utils.trash import archive_record

router = APIRouter(prefix="/api/users", tags=["users"])


from models.schemas import UserProfileUpdate
from utils.auth_utils import hash_password, verify_password

PROFILE_PHOTO_MAX_BYTES = 1024 * 1024
USER_LIST_PROJECTION = {"profilePhoto": 0, "passwordHash": 0, "totpSecret": 0}


def _validate_profile_photo(photo: str) -> str:
    if photo == "":
        return ""

    header, separator, encoded = photo.partition(",")
    if not separator or header not in {"data:image/png;base64", "data:image/jpeg;base64", "data:image/webp;base64"}:
        raise HTTPException(status_code=400, detail="Choose a PNG, JPG, or WebP profile photo.")

    try:
        image = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raise HTTPException(status_code=400, detail="The profile photo is not valid.")

    if not image or len(image) > PROFILE_PHOTO_MAX_BYTES:
        raise HTTPException(status_code=400, detail="Profile photos must be 1 MB or smaller.")

    valid_image = (
        (header == "data:image/png;base64" and image.startswith(b"\x89PNG\r\n\x1a\n"))
        or (header == "data:image/jpeg;base64" and image.startswith(b"\xff\xd8\xff"))
        or (header == "data:image/webp;base64" and image[:4] == b"RIFF" and image[8:12] == b"WEBP")
    )
    if not valid_image:
        raise HTTPException(status_code=400, detail="The file contents do not match a PNG, JPG, or WebP image.")

    return photo


def _serialize(user: dict, include_profile_photo: bool = False) -> dict:
    user["_id"] = str(user["_id"])
    user.pop("passwordHash", None)
    user.pop("totpSecret", None)
    if not include_profile_photo:
        user.pop("profilePhoto", None)
        user.pop("profilePhotoUpdatedAt", None)
    for field in ("branchId", "activeBranchId", "assignedBranchId", "accessRoleId", "createdBy"):
        if user.get(field):
            user[field] = str(user[field])
    for field in ("branchIds", "assignedBranchIds"):
        branch_ids = user.get(field)
        if isinstance(branch_ids, (list, tuple, set)):
            user[field] = [str(branch_id) for branch_id in branch_ids if branch_id]
    return user


def _enforce_custom_user_scope(current_user: dict, target: dict, action: str) -> None:
    """Keep individually permissioned user management within the login's assigned scope."""
    role = current_user.get("role")
    if not current_user.get("accessRoleId") or role == "CEO":
        return

    if target.get("role") in ("CEO", "MASTER_ADMIN") or target.get("systemRole") in ("CEO", "MASTER_ADMIN"):
        raise HTTPException(status_code=403, detail="You cannot manage CEO or Master Admin accounts.")

    assigned_branch_ids = current_user.get("assignedBranchIds") or []
    if not isinstance(assigned_branch_ids, (list, tuple, set)):
        assigned_branch_ids = []
    if current_user.get("branchId"):
        assigned_branch_ids = [*assigned_branch_ids, current_user["branchId"]]
    assigned_branch_ids = {str(branch_id) for branch_id in assigned_branch_ids if branch_id}

    target_branch_ids = target.get("branchIds") or []
    if not isinstance(target_branch_ids, (list, tuple, set)):
        target_branch_ids = []
    if target.get("branchId"):
        target_branch_ids = [*target_branch_ids, target["branchId"]]
    target_branch_ids = {str(branch_id) for branch_id in target_branch_ids if branch_id}

    if assigned_branch_ids:
        if not assigned_branch_ids.intersection(target_branch_ids):
            raise HTTPException(status_code=403, detail=f"Cannot {action} users outside your branch.")
    elif not current_user.get("country") or target.get("country") != current_user.get("country"):
        raise HTTPException(status_code=403, detail=f"Cannot {action} users outside your country.")


@router.patch("/me")
def update_my_profile(data: UserProfileUpdate, current_user=Depends(get_current_user)):
    """Allows the current user to update their own profile (name, email, password)."""
    update_data = {}
    if data.name:
        update_data["name"] = data.name

    if data.email and data.email != current_user.get("email"):
        # Make sure the new email is not already taken by another user
        existing = db.users.find_one({"email": data.email, "_id": {"$ne": current_user["_id"]}})
        if existing:
            raise HTTPException(status_code=400, detail="This email is already in use by another account.")
        update_data["email"] = data.email

    if data.signingCountry is not None:
        update_data["signingCountry"] = data.signingCountry.strip() or None

    if data.profilePhoto is not None:
        update_data["profilePhoto"] = _validate_profile_photo(data.profilePhoto) or None
        update_data["profilePhotoUpdatedAt"] = datetime.now(timezone.utc)

    if data.password:
        if not data.oldPassword:
            raise HTTPException(status_code=400, detail="Current password is required to change password.")
        
        user_doc = db.users.find_one({"_id": ObjectId(current_user["_id"])})
        if not user_doc or not verify_password(data.oldPassword, user_doc.get("passwordHash", "")):
            raise HTTPException(status_code=400, detail="Incorrect current password.")
            
        update_data["passwordHash"] = hash_password(data.password)
        
    if not update_data:
        return {"message": "No updates provided"}
        
    update_query = {"$set": update_data}
    if "passwordHash" in update_data:
        update_query["$inc"] = {"tokenVersion": 1}

    db.users.update_one({"_id": current_user["_id"]}, update_query)
    return {"message": "Profile updated successfully"}


@router.get("/me")
def get_my_profile(current_user=Depends(get_current_user)):
    """Returns the profile information for the currently logged in user."""
    user = dict(current_user)
    photo_fields = db.users.find_one({"_id": current_user["_id"]}, {"profilePhoto": 1}) or {}
    if photo_fields.get("profilePhoto"):
        user["profilePhoto"] = photo_fields["profilePhoto"]
    branch_id = user.get("branchId")
    user = _serialize(user, include_profile_photo=True)
    if branch_id:
        try:
            branch_object_id = branch_id if isinstance(branch_id, ObjectId) else ObjectId(str(branch_id))
        except (InvalidId, TypeError, ValueError):
            branch_object_id = None
        branch = db.branches.find_one({"_id": branch_object_id}) if branch_object_id else None
        user["branchName"] = branch["name"] if branch else "Unknown"
    return user


@router.get("/me/photo")
def get_my_profile_photo(current_user=Depends(get_current_user)):
    user = db.users.find_one({"_id": current_user["_id"]}, {"profilePhoto": 1})
    photo = user.get("profilePhoto") if user else None
    if not photo:
        raise HTTPException(status_code=404, detail="Profile photo not found.")

    header, separator, encoded = photo.partition(",")
    content_types = {
        "data:image/png;base64": "image/png",
        "data:image/jpeg;base64": "image/jpeg",
        "data:image/webp;base64": "image/webp",
    }
    content_type = content_types.get(header)
    if not separator or not content_type:
        raise HTTPException(status_code=404, detail="Profile photo not found.")

    try:
        image = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raise HTTPException(status_code=404, detail="Profile photo not found.")
    if not image:
        raise HTTPException(status_code=404, detail="Profile photo not found.")

    return Response(content=image, media_type=content_type, headers={"Cache-Control": "private, no-store"})


@router.get("/{user_id}/photo")
def get_user_profile_photo(user_id: str, current_user=Depends(get_current_user)):
    try:
        target_id = ObjectId(user_id)
    except (InvalidId, TypeError, ValueError):
        raise HTTPException(status_code=404, detail="User profile photo not found.")

    visible_user_ids = {person["_id"] for person in list_users(current_user)}
    if user_id not in visible_user_ids:
        raise HTTPException(status_code=404, detail="User profile photo not found.")
    target = db.users.find_one({"_id": target_id}, {"profilePhoto": 1})
    photo = target.get("profilePhoto") if target else None
    if not photo:
        raise HTTPException(status_code=404, detail="User profile photo not found.")

    header, separator, encoded = photo.partition(",")
    content_types = {
        "data:image/png;base64": "image/png",
        "data:image/jpeg;base64": "image/jpeg",
        "data:image/webp;base64": "image/webp",
    }
    content_type = content_types.get(header)
    if not separator or not content_type:
        raise HTTPException(status_code=404, detail="User profile photo not found.")
    try:
        image = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raise HTTPException(status_code=404, detail="User profile photo not found.")
    if not image:
        raise HTTPException(status_code=404, detail="User profile photo not found.")

    return Response(content=image, media_type=content_type, headers={"Cache-Control": "private, no-store"})


@router.get("")
def list_users(current_user=Depends(get_current_user)):
    """
    CEO     → all users (directors + branch admins)
    Director → branch admins in their country only
    Branch Admin → 403
    """
    role = current_user["role"]
    branch_id = current_user.get("branchId")
    user_id = current_user["_id"]
    branch_ids = current_user.get("assignedBranchIds") or ([branch_id] if branch_id else [])
    if not isinstance(branch_ids, (list, tuple, set)):
        branch_ids = [branch_id] if branch_id else []

    def branch_conditions(value):
        values = [str(value)]
        try:
            values.append(ObjectId(str(value)))
        except Exception:
            pass
        return [
            {"branchId": {"$in": values}},
            {"branchIds": {"$in": values}},
        ]

    def conditions_for_branches(values):
        return [condition for value in values for condition in branch_conditions(value)]

    if role == "CEO":
        # CEO-level user pickers (service assignment, team access, etc.) must
        # include users across branches. Branch-specific operations apply their
        # own branch membership filter after loading this list.
        query = {}
    elif role == "DIRECTOR" and branch_ids:
        query = {"$or": [*conditions_for_branches(branch_ids), {"_id": user_id}]}
    elif role == "DIRECTOR":
        # Preserve the legacy director fallback, including profiles without a
        # country value.
        query = {"$or": [{"country": current_user.get("country")}, {"_id": user_id}]}
    elif role == "HR" and branch_ids:
        query = {"$or": [*conditions_for_branches(branch_ids), {"_id": user_id}]}
    elif role == "HR" and current_user.get("country"):
        query = {"$or": [{"country": current_user["country"]}, {"_id": user_id}]}
    elif role == "HR":
        query = {}
    elif role in ("BRANCH_ADMIN", "ADMIN") and branch_ids:
        query = {"$or": [*conditions_for_branches(branch_ids), {"_id": user_id}]}
    elif role in ("BRANCH_ADMIN", "ADMIN"):
        return [_serialize(current_user)]
    elif branch_ids:
        query = {"$or": [*conditions_for_branches(branch_ids), {"_id": user_id}]}
    elif current_user.get("country"):
        query = {"$or": [{"country": current_user["country"]}, {"_id": user_id}]}
    else:
        return [_serialize(current_user)]

    cursor = db.users.find(query, USER_LIST_PROJECTION).sort("createdAt", -1)
    return [_serialize(user) for user in cursor]


@router.get("/assignable/lead/{lead_id}")
def list_assignable_users_for_lead(lead_id: str, current_user=Depends(get_current_user)):
    """Return active, access-scoped users for assigning a lead service."""
    if not ObjectId.is_valid(lead_id):
        raise HTTPException(status_code=404, detail="Lead not found.")
    lead_filter = {"_id": ObjectId(lead_id)}
    lead_scope = get_lead_scope_query(current_user)
    if lead_scope:
        lead_filter = {"$and": [lead_filter, lead_scope]}
    if not db.leads.find_one(lead_filter, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Lead not found.")

    users = list_users(current_user)
    return [
        {
            "_id": user["_id"],
            "name": user.get("name") or "",
            "email": user.get("email") or "",
            "role": user.get("accessRoleName") or user.get("roleName") or user.get("role") or "User",
            "isActive": user.get("isActive", True),
            "branchId": str(user["branchId"]) if user.get("branchId") else "",
            "branchIds": [str(value) for value in (user.get("branchIds") or ([user["branchId"]] if user.get("branchId") else []))],
        }
        for user in users
        if user.get("isActive", True) is not False
    ]


@router.get("/directors")
def list_directors(current_user=Depends(get_current_user)):
    """CEO only — list all Directors."""
    role_values = {str(current_user.get(field) or "").strip().upper() for field in ("role", "systemRole")}
    is_ceo = "CEO" in role_values
    if not is_ceo and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="CEO access required")

    director_role_ids = [role["_id"] for role in db.accessRoles.find({"$or": [
        {"baseRole": "DIRECTOR"},
        {"name": {"$regex": "director", "$options": "i"}},
    ]}, {"_id": 1})]
    director_conditions = [
        {"role": "DIRECTOR"},
        {"roleName": {"$regex": "director", "$options": "i"}},
        {"accessRoleName": {"$regex": "director", "$options": "i"}},
    ]
    if director_role_ids:
        director_conditions.append({"accessRoleId": {"$in": director_role_ids}})
    query = {"$or": director_conditions}
    if current_user.get("activeBranchId") and not is_ceo:
        branch_id = current_user["activeBranchId"]
        branch_values = [str(branch_id)]
        if ObjectId.is_valid(str(branch_id)):
            branch_values.append(ObjectId(str(branch_id)))
        query = {"$and": [query, {"$or": [
            {"branchId": {"$in": branch_values}},
            {"branchIds": {"$in": branch_values}},
        ]}]}
    elif not is_ceo:
        assigned_branch_ids = current_user.get("branchIds") or []
        if current_user.get("branchId"):
            assigned_branch_ids = [*assigned_branch_ids, current_user["branchId"]]
        branch_values = []
        for branch_id in assigned_branch_ids:
            branch_values.append(str(branch_id))
            if ObjectId.is_valid(str(branch_id)):
                branch_values.append(ObjectId(str(branch_id)))
        if branch_values:
            query = {"$and": [query, {"$or": [
                {"branchId": {"$in": branch_values}},
                {"branchIds": {"$in": branch_values}},
            ]}]}
        elif current_user.get("country"):
            query = {"$and": [query, {"country": current_user["country"]}]}
        else:
            query = {"$and": [query, {"_id": current_user["_id"]}]}
    cursor = db.users.find(query, USER_LIST_PROJECTION).sort("createdAt", -1)
    directors = []
    for u in cursor:
        u = _serialize(u)
        assigned_branch_ids = u.get("branchIds") or []
        if u.get("branchId"):
            assigned_branch_ids = [*assigned_branch_ids, u["branchId"]]
        branch_assignments = []
        seen_branch_ids = set()
        for branch_id in assigned_branch_ids:
            branch_id = str(branch_id)
            if not branch_id or branch_id in seen_branch_ids or not ObjectId.is_valid(branch_id):
                continue
            seen_branch_ids.add(branch_id)
            branch = db.branches.find_one({"_id": ObjectId(branch_id), "isDeleted": {"$ne": True}})
            if branch:
                branch_assignments.append({
                    "id": branch_id,
                    "name": branch.get("name") or "Branch",
                    "city": branch.get("city") or "",
                    "country": branch.get("country") or "",
                })
        if branch_assignments:
            u["branchAssignments"] = branch_assignments
            u["branchName"] = branch_assignments[0]["name"]
            u["branchCity"] = branch_assignments[0]["city"]
        directors.append(u)
    return directors


@router.get("/branch-admins")
def list_branch_admins(current_user=Depends(get_current_user)):
    """
    CEO → all Branch Admins globally
    Director → Branch Admins in their country only
    """
    role = current_user["role"]
    if role in ("BRANCH_ADMIN", "ADMIN") and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Access denied")

    query = {"role": {"$in": ["BRANCH_ADMIN", "ADMIN"]}}
    if role == "CEO" and current_user.get("activeBranchId"):
        branch_id = current_user["activeBranchId"]
        query["branchId"] = {"$in": [ObjectId(str(branch_id)), str(branch_id)]}
    elif role == "DIRECTOR" or (current_user.get("accessRoleId") and role != "CEO"):
        branch_id = current_user.get("branchId")
        if branch_id:
            query["branchId"] = branch_id
        else:
            query["country"] = current_user.get("country")

    cursor = db.users.find(query, USER_LIST_PROJECTION).sort("createdAt", -1)
    users = []
    for u in cursor:
        u = _serialize(u)
        # Attach branch name for display
        if u.get("branchId"):
            branch = db.branches.find_one({"_id": ObjectId(u["branchId"])})
            u["branchName"] = branch["name"] if branch else "Unknown"
        users.append(u)
    return users


@router.patch("/{user_id}/deactivate")
def deactivate_user(user_id: str, current_user=Depends(get_current_user)):
    """CEO or Director can deactivate a user (soft delete)."""
    if current_user["role"] in ("BRANCH_ADMIN", "ADMIN") and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Access denied")

    # Prevent self-deactivation
    if str(current_user["_id"]) == user_id:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own account")

    try:
        oid = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user ID")

    target = db.users.find_one({"_id": oid})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    _enforce_custom_user_scope(current_user, target, "deactivate")

    # Director can only deactivate users in their branch
    if current_user["role"] == "DIRECTOR" and not current_user.get("accessRoleId"):
        branch_id = current_user.get("branchId")
        if branch_id:
            if str(target.get("branchId")) != str(branch_id):
                raise HTTPException(status_code=403, detail="Cannot deactivate users outside your branch")
        elif target.get("country") != current_user.get("country"):
            raise HTTPException(status_code=403, detail="Cannot deactivate users outside your country")
            
        if target["role"] == "DIRECTOR":
            raise HTTPException(status_code=403, detail="Directors cannot deactivate other Directors")

    db.users.update_one({"_id": oid}, {"$set": {"isActive": False}})
    return {"message": "User deactivated successfully"}


@router.patch("/{user_id}/activate")
def activate_user(user_id: str, current_user=Depends(get_current_user)):
    """CEO or Director can reactivate a user."""
    if current_user["role"] in ("BRANCH_ADMIN", "ADMIN") and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Access denied")

    try:
        oid = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user ID")

    target = db.users.find_one({"_id": oid})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    _enforce_custom_user_scope(current_user, target, "activate")

    if current_user["role"] == "DIRECTOR" and not current_user.get("accessRoleId"):
        branch_id = current_user.get("branchId")
        if branch_id:
            if str(target.get("branchId")) != str(branch_id):
                raise HTTPException(status_code=403, detail="Cannot activate users outside your branch")
        elif target.get("country") != current_user.get("country"):
            raise HTTPException(status_code=403, detail="Cannot activate users outside your country")

    db.users.update_one({"_id": oid}, {"$set": {"isActive": True}})
    return {"message": "User activated successfully"}



@router.delete("/{user_id}")
def delete_user(user_id: str, current_user=Depends(get_current_user)):
    """
    Move a user account to Trash.
    CEO → can delete any Director or Branch Admin
    Director → can delete Branch Admins in their own country/branch only
    """
    if current_user["role"] in ("BRANCH_ADMIN", "ADMIN") and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Access denied")

    # Prevent self-deletion
    if str(current_user["_id"]) == user_id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account")

    try:
        oid = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user ID")

    target = db.users.find_one({"_id": oid})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    _enforce_custom_user_scope(current_user, target, "delete")

    # Director restrictions
    if current_user["role"] == "DIRECTOR" and not current_user.get("accessRoleId"):
        if target["role"] not in ("BRANCH_ADMIN", "ADMIN"):
            raise HTTPException(status_code=403, detail="Directors can only delete Branch Admins")
        branch_id = current_user.get("branchId")
        if branch_id:
            if str(target.get("branchId")) != str(branch_id):
                raise HTTPException(status_code=403, detail="Cannot delete users outside your branch")
        elif target.get("country") != current_user.get("country"):
            raise HTTPException(status_code=403, detail="Cannot delete users outside your country")

    archive_record("users", target, "Users", "User", current_user, target.get("name") or target.get("email") or user_id)
    return {"message": f"User '{target.get('name', user_id)}' moved to Trash"}
