import base64
import binascii
import re
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import gridfs
from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

from middleware.auth import get_current_user
from utils.db import db


router = APIRouter(prefix="/api/desktop/monitoring", tags=["desktop-monitoring"])
CONSENT_VERSION = "pangaea-screen-capture-v2"
ACCEPTED_CONSENT_VERSIONS = {"pangaea-screen-capture-v1", CONSENT_VERSION}
RETENTION_DAYS = 7
CAPTURE_TIMEZONE = ZoneInfo("Asia/Kolkata")
MAX_IMAGE_BYTES = 8 * 1024 * 1024
CAPTURE_FILES = "desktopScreenCaptureFiles"
_INDEX_READY = False


class ScreenCapturePayload(BaseModel):
    imageBase64: str = Field(min_length=8)
    capturedAt: datetime
    screenLabel: str = Field(default="Display", max_length=100)
    consentVersion: str = Field(max_length=80)


def _require_desktop_client(request: Request):
    if request.headers.get("X-Pangaea-Desktop-Client", "").casefold() != "pangaea-desktop":
        raise HTTPException(status_code=404, detail="Not found")


def _require_master_admin(user: dict):
    if user.get("systemRole") != "MASTER_ADMIN" and user.get("role") != "MASTER_ADMIN":
        raise HTTPException(status_code=403, detail="Only Master Admin can view desktop captures.")


def _capture_store():
    return gridfs.GridFS(db, collection=CAPTURE_FILES)


def _ensure_capture_index():
    global _INDEX_READY
    if not _INDEX_READY:
        db.desktopScreenCaptures.create_index("capturedAt")
        _INDEX_READY = True


def _utc_iso(value):
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat()


def _purge_expired(now):
    _ensure_capture_index()
    cutoff = now - timedelta(days=RETENTION_DAYS)
    expired = db.desktopScreenCaptures.find({"capturedAt": {"$lt": cutoff}}, {"gridFsId": 1}).limit(500)
    store = _capture_store()
    for capture in expired:
        if capture.get("gridFsId"):
            try:
                store.delete(capture["gridFsId"])
            except (gridfs.errors.NoFile, KeyError):
                pass
        db.desktopScreenCaptures.delete_one({"_id": capture["_id"]})


def _serialize_capture(capture):
    captured_at = capture["capturedAt"]
    if captured_at.tzinfo is None:
        captured_at = captured_at.replace(tzinfo=timezone.utc)
    return {
        "id": str(capture["_id"]),
        "userName": capture.get("userName") or "Unknown user",
        "email": capture.get("email") or "",
        "role": capture.get("role") or "",
        "screenLabel": capture.get("screenLabel") or "Display",
        "capturedAt": _utc_iso(captured_at),
        "dateFolder": capture.get("dateFolder") or captured_at.astimezone(CAPTURE_TIMEZONE).date().isoformat(),
        "imageUrl": f"/api/desktop/monitoring/captures/{capture['_id']}/image",
    }


@router.post("/captures")
def upload_screen_capture(payload: ScreenCapturePayload, request: Request, current_user=Depends(get_current_user)):
    _require_desktop_client(request)
    if current_user.get("systemRole") != "MASTER_ADMIN" and current_user.get("role") != "MASTER_ADMIN":
        # Older EXE builds still attempt uploads for every login. Acknowledge
        # and discard those attempts so they neither create records nor sign
        # users out of older desktop builds on a permission response.
        return {"ok": True, "skipped": True}
    if payload.consentVersion not in ACCEPTED_CONSENT_VERSIONS:
        raise HTTPException(status_code=403, detail="The current screen-capture terms have not been accepted.")
    encoded = payload.imageBase64.split(",", 1)[-1].strip()
    if len(encoded) > ((MAX_IMAGE_BYTES + 2) // 3) * 4:
        raise HTTPException(status_code=413, detail="Screenshot is larger than the 8 MB limit.")
    try:
        image = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Screenshot data is invalid.") from exc
    if len(image) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Screenshot is larger than the 8 MB limit.")
    if not image.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=400, detail="Only JPEG screenshots are accepted.")

    captured_at = payload.capturedAt
    if captured_at.tzinfo is None:
        captured_at = captured_at.replace(tzinfo=timezone.utc)
    captured_at = captured_at.astimezone(timezone.utc)
    date_folder = captured_at.astimezone(CAPTURE_TIMEZONE).date().isoformat()
    now = datetime.now(timezone.utc)
    if captured_at > now + timedelta(minutes=5) or captured_at < now - timedelta(minutes=10):
        raise HTTPException(status_code=400, detail="Screenshot timestamp is outside the allowed window.")

    _purge_expired(now)
    user_folder = str(current_user["_id"])
    filename = f"screen-{captured_at:%Y%m%dT%H%M%S}-{re.sub(r'[^a-zA-Z0-9_-]', '-', payload.screenLabel)[:40]}.jpg"
    grid_file_id = _capture_store().put(
        image,
        filename=filename,
        content_type="image/jpeg",
        metadata={"userId": current_user["_id"], "userFolder": user_folder, "dateFolder": date_folder, "capturedAt": captured_at},
    )
    document = {
        "gridFsId": grid_file_id,
        "userId": current_user["_id"],
        "userFolder": user_folder,
        "dateFolder": date_folder,
        "userName": current_user.get("name") or current_user.get("fullName") or current_user.get("email") or "Unknown user",
        "email": current_user.get("email") or "",
        "role": current_user.get("systemRole") or current_user.get("role") or "",
        "screenLabel": payload.screenLabel,
        "capturedAt": captured_at,
        "createdAt": now,
        "consentVersion": payload.consentVersion,
        "filename": filename,
    }
    result = db.desktopScreenCaptures.insert_one(document)
    document["_id"] = result.inserted_id
    return {"ok": True, "id": str(result.inserted_id)}


@router.get("/captures/dates")
def list_screen_capture_dates(
    request: Request,
    user_id: str = Query(..., min_length=1, max_length=40),
    current_user=Depends(get_current_user),
):
    _require_desktop_client(request)
    _require_master_admin(current_user)
    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=400, detail="User folder is invalid.")
    if user_id != str(current_user["_id"]):
        return {"dates": [], "retentionDays": RETENTION_DAYS, "timezone": "Asia/Kolkata"}

    now = datetime.now(timezone.utc)
    _purge_expired(now)
    folders = list(db.desktopScreenCaptures.aggregate([
        {"$match": {
            "userId": ObjectId(user_id),
            "capturedAt": {"$gte": now - timedelta(days=RETENTION_DAYS)},
        }},
        {"$group": {
            "_id": {"$dateToString": {
                "format": "%Y-%m-%d",
                "date": "$capturedAt",
                "timezone": "Asia/Kolkata",
            }},
            "captureCount": {"$sum": 1},
            "lastCapture": {"$max": "$capturedAt"},
        }},
        {"$sort": {"_id": -1}},
    ]))
    return {
        "dates": [{
            "dateFolder": folder["_id"],
            "captureCount": folder.get("captureCount", 0),
            "lastCapture": _utc_iso(folder["lastCapture"]),
        } for folder in folders],
        "retentionDays": RETENTION_DAYS,
        "timezone": "Asia/Kolkata",
    }


@router.get("/captures")
def list_screen_captures(
    request: Request,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    search: str = Query(default="", max_length=120),
    user_id: str = Query(default="", max_length=40),
    date_folder: str = Query(default="", max_length=10),
    current_user=Depends(get_current_user),
):
    _require_desktop_client(request)
    _require_master_admin(current_user)
    now = datetime.now(timezone.utc)
    _purge_expired(now)
    query = {
        "capturedAt": {"$gte": now - timedelta(days=RETENTION_DAYS)},
        "userId": current_user["_id"],
    }
    if user_id:
        if not ObjectId.is_valid(user_id):
            raise HTTPException(status_code=400, detail="User folder is invalid.")
        if user_id != str(current_user["_id"]):
            query["userId"] = {"$in": []}
    if date_folder:
        if not user_id:
            raise HTTPException(status_code=400, detail="A user folder is required for a date folder.")
        try:
            selected_date = date.fromisoformat(date_folder)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Date folder is invalid.") from exc
        if selected_date.isoformat() != date_folder:
            raise HTTPException(status_code=400, detail="Date folder is invalid.")
        local_start = datetime.combine(selected_date, time.min, tzinfo=CAPTURE_TIMEZONE)
        local_end = local_start + timedelta(days=1)
        query["capturedAt"] = {
            "$gte": max(local_start.astimezone(timezone.utc), now - timedelta(days=RETENTION_DAYS)),
            "$lt": local_end.astimezone(timezone.utc),
        }
    term = search.strip()
    if term:
        safe_term = re.escape(term)
        query["$or"] = [
            {"userName": {"$regex": safe_term, "$options": "i"}},
            {"email": {"$regex": safe_term, "$options": "i"}},
            {"role": {"$regex": safe_term, "$options": "i"}},
        ]
    total = db.desktopScreenCaptures.count_documents(query)
    rows = list(db.desktopScreenCaptures.find(query).sort("capturedAt", -1).skip((page - 1) * page_size).limit(page_size))
    return {
        "items": [_serialize_capture(row) for row in rows],
        "total": total,
        "page": page,
        "pageSize": page_size,
        "totalPages": (total + page_size - 1) // page_size,
        "retentionDays": RETENTION_DAYS,
    }


@router.get("/captures/folders")
def list_screen_capture_folders(
    request: Request,
    search: str = Query(default="", max_length=120),
    current_user=Depends(get_current_user),
):
    _require_desktop_client(request)
    _require_master_admin(current_user)
    now = datetime.now(timezone.utc)
    _purge_expired(now)
    current_user_id = current_user["_id"]
    term = search.strip()
    safe_term = re.escape(term) if term else ""
    folders = list(db.desktopScreenCaptures.aggregate([
        {"$match": {
            "userId": current_user_id,
            "capturedAt": {"$gte": now - timedelta(days=RETENTION_DAYS)},
        }},
        {"$group": {
            "_id": "$userId",
            "userName": {"$last": "$userName"},
            "email": {"$last": "$email"},
            "role": {"$last": "$role"},
            "captureCount": {"$sum": 1},
            "lastCapture": {"$max": "$capturedAt"},
        }},
        {"$sort": {"userName": 1}},
    ]))
    user_query = {"isActive": {"$ne": False}}
    if term:
        user_query["$or"] = [
            {"name": {"$regex": safe_term, "$options": "i"}},
            {"email": {"$regex": safe_term, "$options": "i"}},
            {"role": {"$regex": safe_term, "$options": "i"}},
            {"systemRole": {"$regex": safe_term, "$options": "i"}},
            {"accessRoleName": {"$regex": safe_term, "$options": "i"}},
        ]
    user_projection = {"name": 1, "email": 1, "role": 1, "systemRole": 1, "accessRoleName": 1}
    folders_by_user = {}
    for user in db.users.find(user_query, user_projection):
        stored_role = user.get("systemRole") or user.get("role") or ""
        role_name = "Master Admin" if stored_role == "MASTER_ADMIN" else user.get("accessRoleName") or user.get("role") or stored_role
        user_id = str(user["_id"])
        folders_by_user[user_id] = {
            "id": user_id,
            "userName": user.get("name") or user.get("email") or "Unknown user",
            "email": user.get("email") or "",
            "role": role_name,
            "captureCount": 0,
            "lastCapture": None,
        }

    # Only the currently signed-in Master Admin's captures are shown. Other
    # users still have folders, but their counts stay at zero in this gallery.
    current_id = str(current_user_id)
    for folder in folders:
        user_id = str(folder["_id"])
        existing = folders_by_user.get(user_id)
        if existing and user_id == current_id:
            existing["captureCount"] = folder.get("captureCount", 0)
            existing["lastCapture"] = folder.get("lastCapture")
            existing["userName"] = folder.get("userName") or existing["userName"]
            existing["email"] = folder.get("email") or existing["email"]
            existing["role"] = folder.get("role") or existing["role"]
        elif user_id == current_id:
            folders_by_user[user_id] = {
                "id": user_id,
                "userName": folder.get("userName") or "Unknown user",
                "email": folder.get("email") or "",
                "role": folder.get("role") or "",
                "captureCount": folder.get("captureCount", 0),
                "lastCapture": folder.get("lastCapture"),
            }

    if current_id not in folders_by_user:
        folders_by_user[current_id] = {
            "id": current_id,
            "userName": current_user.get("name") or current_user.get("fullName") or current_user.get("email") or "Master Admin",
            "email": current_user.get("email") or "",
            "role": "Master Admin",
            "captureCount": 0,
            "lastCapture": None,
        }

    visible_folders = sorted(folders_by_user.values(), key=lambda folder: folder["userName"].casefold())
    return {
        "folders": [{
            **folder,
            "lastCapture": _utc_iso(folder["lastCapture"]) if folder.get("lastCapture") else None,
        } for folder in visible_folders],
        "retentionDays": RETENTION_DAYS,
    }


@router.get("/captures/{capture_id}/image")
def get_screen_capture_image(capture_id: str, request: Request, current_user=Depends(get_current_user)):
    _require_desktop_client(request)
    _require_master_admin(current_user)
    try:
        capture = db.desktopScreenCaptures.find_one({"_id": ObjectId(capture_id), "userId": current_user["_id"]})
    except (InvalidId, TypeError, ValueError):
        capture = None
    captured_at = capture.get("capturedAt") if capture else None
    if captured_at and captured_at.tzinfo is None:
        captured_at = captured_at.replace(tzinfo=timezone.utc)
    if not capture or not captured_at or captured_at < datetime.now(timezone.utc) - timedelta(days=RETENTION_DAYS):
        raise HTTPException(status_code=404, detail="Capture not found or expired.")
    try:
        image = _capture_store().get(capture["gridFsId"]).read()
    except (gridfs.errors.NoFile, KeyError):
        raise HTTPException(status_code=404, detail="Capture file is no longer available.")
    return Response(
        content=image,
        media_type="image/jpeg",
        headers={"Cache-Control": "no-store", "Content-Disposition": "inline; filename=screen-capture.jpg"},
    )
