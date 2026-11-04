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
from middleware.auth import get_current_user
from utils.trash import archive_record

router = APIRouter(prefix="/api/users", tags=["users"])


from models.schemas import UserProfileUpdate
from utils.auth_utils import hash_password, verify_password

PROFILE_PHOTO_MAX_BYTES = 1024 * 1024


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
    if user.get("branchId"):
        user["branchId"] = str(user["branchId"])
    if user.get("createdBy"):
        user["createdBy"] = str(user["createdBy"])
    return user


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
    user = _serialize(user, include_profile_photo=True)
    if user.get("branchId"):
        branch = db.branches.find_one({"_id": ObjectId(user["branchId"])})
        user["branchName"] = branch["name"] if branch else "Unknown"
    return user


@router.get("/me/photo")
def get_my_profile_photo(current_user=Depends(get_current_user)):
    photo = current_user.get("profilePhoto")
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

    if role == "CEO":
        cursor = db.users.find({}).sort("createdAt", -1)
    elif role == "DIRECTOR":
        branch_id = current_user.get("branchId")
        if branch_id:
            cursor = db.users.find({
                "$or": [
                    {"branchId": branch_id},
                    {"_id": current_user["_id"]}
                ]
            }).sort("createdAt", -1)
        else:
            # Fallback for legacy Directors without branchId
            cursor = db.users.find({
                "$or": [
                    {"country": current_user.get("country")},
                    {"_id": current_user["_id"]}
                ]
            }).sort("createdAt", -1)
    elif role == "HR":
        branch_id = current_user.get("branchId")
        if branch_id:
            cursor = db.users.find({
                "$or": [
                    {"branchId": branch_id},
                    {"_id": current_user["_id"]}
                ]
            }).sort("createdAt", -1)
        elif current_user.get("country"):
            cursor = db.users.find({
                "$or": [
                    {"country": current_user.get("country")},
                    {"_id": current_user["_id"]}
                ]
            }).sort("createdAt", -1)
        else:
            cursor = db.users.find({}).sort("createdAt", -1)
    elif role in ("BRANCH_ADMIN", "ADMIN"):
        branch_id = current_user.get("branchId")
        if branch_id:
            try:
                cursor = db.users.find({
                    "$or": [
                        {"branchId": ObjectId(branch_id)},
                        {"_id": current_user["_id"]}
                    ]
                }).sort("createdAt", -1)
            except Exception:
                cursor = db.users.find({
                    "$or": [
                        {"branchId": branch_id},
                        {"_id": current_user["_id"]}
                    ]
                }).sort("createdAt", -1)
        else:
            return [_serialize(current_user)]
    else:
        branch_id = current_user.get("branchId")
        if branch_id:
            try:
                cursor = db.users.find({
                    "$or": [
                        {"branchId": ObjectId(branch_id)},
                        {"_id": current_user["_id"]}
                    ]
                }).sort("createdAt", -1)
            except Exception:
                cursor = db.users.find({
                    "$or": [
                        {"branchId": branch_id},
                        {"_id": current_user["_id"]}
                    ]
                }).sort("createdAt", -1)
        elif current_user.get("country"):
            cursor = db.users.find({
                "$or": [
                    {"country": current_user.get("country")},
                    {"_id": current_user["_id"]}
                ]
            }).sort("createdAt", -1)
        else:
            return [_serialize(current_user)]

    return [_serialize(u) for u in cursor]


@router.get("/directors")
def list_directors(current_user=Depends(get_current_user)):
    """CEO only — list all Directors."""
    if current_user["role"] != "CEO":
        raise HTTPException(status_code=403, detail="CEO access required")

    cursor = db.users.find({"role": "DIRECTOR"}).sort("createdAt", -1)
    directors = []
    for u in cursor:
        u = _serialize(u)
        if u.get("branchId"):
            branch = db.branches.find_one({"_id": ObjectId(u["branchId"])})
            u["branchName"] = branch["name"] if branch else "Unknown"
        directors.append(u)
    return directors


@router.get("/branch-admins")
def list_branch_admins(current_user=Depends(get_current_user)):
    """
    CEO → all Branch Admins globally
    Director → Branch Admins in their country only
    """
    role = current_user["role"]
    if role in ("BRANCH_ADMIN", "ADMIN"):
        raise HTTPException(status_code=403, detail="Access denied")

    query = {"role": {"$in": ["BRANCH_ADMIN", "ADMIN"]}}
    if role == "DIRECTOR":
        branch_id = current_user.get("branchId")
        if branch_id:
            query["branchId"] = branch_id
        else:
            query["country"] = current_user.get("country")

    cursor = db.users.find(query).sort("createdAt", -1)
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
    if current_user["role"] in ("BRANCH_ADMIN", "ADMIN"):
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

    # Director can only deactivate users in their branch
    if current_user["role"] == "DIRECTOR":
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
    if current_user["role"] in ("BRANCH_ADMIN", "ADMIN"):
        raise HTTPException(status_code=403, detail="Access denied")

    try:
        oid = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user ID")

    target = db.users.find_one({"_id": oid})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    if current_user["role"] == "DIRECTOR":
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
    if current_user["role"] in ("BRANCH_ADMIN", "ADMIN"):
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

    # Director restrictions
    if current_user["role"] == "DIRECTOR":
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
