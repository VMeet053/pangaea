from datetime import datetime, timezone
from typing import Literal

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from middleware.auth import get_current_user
from utils.db import db


router = APIRouter(prefix="/api/announcements", tags=["announcements"])

AnnouncementRole = Literal["CEO", "DIRECTOR", "BRANCH_ADMIN", "ADMIN", "HR"]


class AnnouncementCreate(BaseModel):
    targetRole: AnnouncementRole
    title: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=1, max_length=5000)


def _announcement_query(current_user):
    if current_user.get("role") == "CEO":
        return {}
    return {"targetRole": current_user.get("role")}


def _serialize_announcement(item, user_id):
    created_at = item.get("createdAt")
    return {
        "_id": str(item["_id"]),
        "title": item.get("title") or "Announcement",
        "message": item.get("message") or "",
        "targetRole": item.get("targetRole") or "",
        "createdByName": item.get("createdByName") or "Pangaea CEO",
        "createdAt": created_at.isoformat() if isinstance(created_at, datetime) else "",
        "isRead": str(user_id) in {str(value) for value in (item.get("readBy") or [])},
    }


@router.get("")
def list_announcements(current_user=Depends(get_current_user)):
    user_id = str(current_user["_id"])
    cursor = db.announcements.find(_announcement_query(current_user)).sort("createdAt", -1).limit(200)
    return [_serialize_announcement(item, user_id) for item in cursor]


@router.get("/unread-count")
def get_unread_announcement_count(current_user=Depends(get_current_user)):
    query = _announcement_query(current_user)
    query["readBy"] = {"$ne": str(current_user["_id"])}
    return {"count": db.announcements.count_documents(query)}


@router.post("")
def create_announcement(payload: AnnouncementCreate, current_user=Depends(get_current_user)):
    if current_user.get("role") != "CEO" and not current_user.get("accessRoleId"):
        raise HTTPException(status_code=403, detail="Only the CEO can create announcements.")

    title = payload.title.strip()
    message = payload.message.strip()
    if not title or not message:
        raise HTTPException(status_code=400, detail="Add a title and announcement message.")

    created_by = str(current_user["_id"])
    result = db.announcements.insert_one({
        "title": title,
        "message": message,
        "targetRole": payload.targetRole,
        "createdBy": ObjectId(created_by),
        "createdByName": current_user.get("name") or "Pangaea CEO",
        "createdAt": datetime.now(timezone.utc),
        "readBy": [],
    })
    return {"id": str(result.inserted_id)}


@router.post("/{announcement_id}/read")
def mark_announcement_read(announcement_id: str, current_user=Depends(get_current_user)):
    if not ObjectId.is_valid(announcement_id):
        raise HTTPException(status_code=404, detail="Announcement not found.")

    announcement = db.announcements.find_one({"_id": ObjectId(announcement_id)})
    if not announcement:
        raise HTTPException(status_code=404, detail="Announcement not found.")
    if current_user.get("role") != "CEO" and not current_user.get("accessRoleId") and announcement.get("targetRole") != current_user.get("role"):
        raise HTTPException(status_code=404, detail="Announcement not found.")

    db.announcements.update_one(
        {"_id": announcement["_id"]},
        {"$addToSet": {"readBy": str(current_user["_id"])}},
    )
    return {"isRead": True}
