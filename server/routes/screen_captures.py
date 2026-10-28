from datetime import datetime, timezone

import gridfs
from bson import ObjectId
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response

from middleware.auth import get_current_user
from utils.db import db

router = APIRouter(prefix="/api/screen-captures", tags=["screen captures"])
MAX_IMAGE_SIZE = 600 * 1024
CAPTURE_INTERVAL_SECONDS = 55


@router.post("")
async def upload_screen_capture(file: UploadFile = File(...), current_user=Depends(get_current_user)):
    if file.content_type not in {"image/jpeg", "image/png"}:
        raise HTTPException(status_code=400, detail="Only JPEG and PNG captures are accepted")
    content = await file.read(MAX_IMAGE_SIZE + 1)
    if not content or len(content) > MAX_IMAGE_SIZE:
        raise HTTPException(status_code=413, detail="Capture is empty or exceeds the 600 KB limit")

    now = datetime.now(timezone.utc)
    previous = db.screenCaptures.find_one(
        {"userId": current_user["_id"]}, sort=[("capturedAt", -1)], projection={"capturedAt": 1}
    )
    if previous and (now - previous["capturedAt"]).total_seconds() < CAPTURE_INTERVAL_SECONDS:
        raise HTTPException(status_code=429, detail="Captures are limited to one per minute")

    file_id = gridfs.GridFS(db).put(
        content,
        filename=f"capture-{current_user['_id']}-{now.strftime('%Y%m%dT%H%M%SZ')}.jpg",
        content_type=file.content_type,
        metadata={"userId": str(current_user["_id"]), "capturedAt": now},
    )
    record = {
        "userId": current_user["_id"],
        "userName": current_user.get("name") or current_user.get("email") or "Unknown user",
        "capturedAt": now,
        "fileId": file_id,
        "contentType": file.content_type,
    }
    try:
        result = db.screenCaptures.insert_one(record)
    except Exception:
        gridfs.GridFS(db).delete(file_id)
        raise
    return {"id": str(result.inserted_id), "capturedAt": now}


def _require_ceo(user):
    if user.get("role") != "CEO":
        raise HTTPException(status_code=403, detail="Only the CEO can view screen captures")


@router.get("")
def list_screen_captures(current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    cursor = db.screenCaptures.find().sort("capturedAt", -1).limit(1000)
    return [{
        "id": str(item["_id"]),
        "userId": str(item["userId"]),
        "userName": item.get("userName", "Unknown user"),
        "capturedAt": item.get("capturedAt"),
        "imageUrl": f"/api/screen-captures/{item['_id']}/image",
    } for item in cursor]


@router.get("/{capture_id}/image")
def get_screen_capture_image(capture_id: str, current_user=Depends(get_current_user)):
    _require_ceo(current_user)
    try:
        capture = db.screenCaptures.find_one({"_id": ObjectId(capture_id)})
    except Exception:
        capture = None
    if not capture:
        raise HTTPException(status_code=404, detail="Capture not found")
    try:
        image = gridfs.GridFS(db).get(capture["fileId"]).read()
    except gridfs.errors.NoFile:
        raise HTTPException(status_code=404, detail="Capture image is missing")
    return Response(
        content=image,
        media_type=capture.get("contentType", "image/jpeg"),
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )
