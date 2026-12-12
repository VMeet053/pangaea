import base64
import binascii
import gridfs
import hashlib
import io
import mimetypes
import os
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from bson import ObjectId
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field
from pymongo import ReturnDocument

from middleware.auth import get_current_user
from utils.db import db


router = APIRouter(prefix="/api/chat", tags=["chat"])
MAX_DIRECT_ATTACHMENT_BYTES = 4 * 1024 * 1024
UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024
MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024
UPLOAD_SESSION_TTL = timedelta(hours=24)
ALLOWED_EXTENSIONS = {
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".txt",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".zip",
}
FILES = gridfs.GridFS(db, collection="chat_files")


class SendMessagePayload(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


class StartConversationPayload(BaseModel):
    recipientId: str


class StartAttachmentUploadPayload(BaseModel):
    fileName: str = Field(min_length=1, max_length=255)
    size: int = Field(gt=0, le=MAX_ATTACHMENT_BYTES)
    contentType: str = Field(default="", max_length=255)
    text: str = Field(default="", max_length=5000)


def _user_id(user):
    return user["_id"] if isinstance(user["_id"], ObjectId) else ObjectId(str(user["_id"]))


def _parse_id(value, label):
    if not ObjectId.is_valid(str(value or "")):
        raise HTTPException(status_code=404, detail=f"{label} not found.")
    return ObjectId(str(value))


def _iso_datetime(value):
    if not value:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def _serialize_message(message, conversation_id=None):
    attachment = message.get("attachment") or None
    sender_id = str(message["senderId"])
    seen_by_others = [
        timestamp
        for reader_id, timestamp in (message.get("seenAtByUser") or {}).items()
        if str(reader_id) != sender_id and timestamp
    ]
    seen_at = max(seen_by_others) if seen_by_others else None
    return {
        "_id": str(message["_id"]),
        "conversationId": str(conversation_id or message["conversationId"]),
        "senderId": str(message["senderId"]),
        "senderName": message.get("senderName") or "User",
        "text": message.get("text") or "",
        "attachment": ({
            "fileName": attachment.get("fileName") or "Shared file",
            "size": int(attachment.get("size") or 0),
            "contentType": attachment.get("contentType") or "application/octet-stream",
            "url": f"/api/chat/messages/{message['_id']}/attachment",
        } if attachment else None),
        "createdAt": _iso_datetime(message.get("createdAt")),
        "seenAt": _iso_datetime(seen_at),
    }


def _require_conversation(conversation_id, user):
    conversation_oid = _parse_id(conversation_id, "Conversation")
    user_oid = _user_id(user)
    conversation = db.chatConversations.find_one({
        "_id": conversation_oid,
        "participantIds": user_oid,
    })
    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return conversation, user_oid


def _delete_upload_chunks(upload_id):
    chunks = db.chatUploadChunks.find({"uploadId": upload_id}, {"gridFsId": 1})
    for chunk in chunks:
        try:
            FILES.delete(chunk["gridFsId"])
        except gridfs.errors.NoFile:
            pass
    db.chatUploadChunks.delete_many({"uploadId": upload_id})


def _cleanup_expired_uploads(now=None):
    now = now or datetime.now(timezone.utc)
    expired = db.chatUploadSessions.find({"expiresAt": {"$lte": now}}, {"_id": 1})
    for session in expired:
        _delete_upload_chunks(session["_id"])
    db.chatUploadSessions.delete_many({"expiresAt": {"$lte": now}})


def _get_upload_session(upload_id, conversation, user_oid):
    if not ObjectId.is_valid(str(upload_id or "")):
        raise HTTPException(status_code=404, detail="Upload session not found.")
    session = db.chatUploadSessions.find_one({
        "_id": ObjectId(str(upload_id)),
        "conversationId": conversation["_id"],
        "userId": user_oid,
        "expiresAt": {"$gt": datetime.now(timezone.utc)},
    })
    if not session:
        raise HTTPException(status_code=404, detail="Upload session expired or not found.")
    return session


def _person_summary(person):
    if not person:
        return {"_id": "", "name": "Former user", "email": "", "role": ""}
    return {
        "_id": str(person["_id"]),
        "name": person.get("name") or person.get("email") or "Unnamed user",
        "email": person.get("email") or "",
        "role": person.get("accessRoleName") or person.get("roleName") or person.get("role") or "User",
        "baseRole": person.get("role") or "",
    }


@router.get("/users")
def list_chat_users(current_user=Depends(get_current_user)):
    """List every active CRM login so staff can start a direct conversation."""
    users = db.users.find(
        {"isActive": {"$ne": False}, "_id": {"$ne": _user_id(current_user)}},
        {"name": 1, "email": 1, "role": 1, "roleName": 1, "accessRoleName": 1},
    ).sort("name", 1)
    return [_person_summary(person) for person in users]


@router.get("/users/{user_id}/photo")
def get_chat_user_photo(user_id: str, current_user=Depends(get_current_user)):
    """Serve profile photos only for active teammates visible in Chat."""
    target_id = _parse_id(user_id, "User")
    if target_id == _user_id(current_user):
        raise HTTPException(status_code=404, detail="Chat teammate photo not found.")

    target = db.users.find_one(
        {"_id": target_id, "isActive": {"$ne": False}},
        {"profilePhoto": 1},
    )
    photo = target.get("profilePhoto") if target else None
    if not photo:
        raise HTTPException(status_code=404, detail="Chat teammate photo not found.")

    header, separator, encoded = photo.partition(",")
    content_types = {
        "data:image/png;base64": "image/png",
        "data:image/jpeg;base64": "image/jpeg",
        "data:image/webp;base64": "image/webp",
    }
    content_type = content_types.get(header)
    if not separator or not content_type:
        raise HTTPException(status_code=404, detail="Chat teammate photo not found.")
    try:
        image = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raise HTTPException(status_code=404, detail="Chat teammate photo not found.")
    if not image:
        raise HTTPException(status_code=404, detail="Chat teammate photo not found.")

    return Response(content=image, media_type=content_type, headers={"Cache-Control": "private, no-store"})


@router.get("/unread-count")
def unread_message_count(current_user=Depends(get_current_user)):
    """Return the signed-in user's total unread direct messages."""
    user_oid = _user_id(current_user)
    conversation_ids = [
        conversation["_id"]
        for conversation in db.chatConversations.find({"participantIds": user_oid}, {"_id": 1})
    ]
    if not conversation_ids:
        return {"count": 0}
    count = db.chatMessages.count_documents({
        "conversationId": {"$in": conversation_ids},
        "senderId": {"$ne": user_oid},
        "readBy": {"$ne": user_oid},
    })
    return {"count": count}


@router.get("/conversations")
def list_conversations(current_user=Depends(get_current_user)):
    user_oid = _user_id(current_user)
    conversations = list(db.chatConversations.find({"participantIds": user_oid}).sort("updatedAt", -1).limit(200))
    partner_ids = [
        participant_id
        for conversation in conversations
        for participant_id in conversation.get("participantIds", [])
        if participant_id != user_oid
    ]
    people = {
        person["_id"]: person
        for person in db.users.find(
            {"_id": {"$in": partner_ids}},
            {"name": 1, "email": 1, "role": 1, "roleName": 1, "accessRoleName": 1},
        )
    } if partner_ids else {}

    result = []
    for conversation in conversations:
        partner_id = next((item for item in conversation.get("participantIds", []) if item != user_oid), None)
        last_message = db.chatMessages.find_one({"conversationId": conversation["_id"]}, sort=[("createdAt", -1)])
        unread_count = db.chatMessages.count_documents({
            "conversationId": conversation["_id"],
            "senderId": {"$ne": user_oid},
            "readBy": {"$ne": user_oid},
        })
        result.append({
            "_id": str(conversation["_id"]),
            "partner": _person_summary(people.get(partner_id)),
            "lastMessage": _serialize_message(last_message, conversation["_id"]) if last_message else None,
            "unreadCount": unread_count,
            "updatedAt": _iso_datetime(conversation.get("updatedAt")),
        })
    return result


@router.post("/conversations")
def start_conversation(payload: StartConversationPayload, current_user=Depends(get_current_user)):
    sender_oid = _user_id(current_user)
    recipient_oid = _parse_id(payload.recipientId, "User")
    if sender_oid == recipient_oid:
        raise HTTPException(status_code=400, detail="Choose another user to start a chat.")
    recipient = db.users.find_one({"_id": recipient_oid, "isActive": {"$ne": False}}, {"_id": 1})
    if not recipient:
        raise HTTPException(status_code=404, detail="Active user not found.")

    participant_ids = sorted([sender_oid, recipient_oid], key=str)
    key = ":".join(str(value) for value in participant_ids)
    conversation_oid = ObjectId(hashlib.sha256(key.encode("utf-8")).hexdigest()[:24])
    now = datetime.now(timezone.utc)
    conversation = db.chatConversations.find_one_and_update(
        {"_id": conversation_oid},
        {"$setOnInsert": {"key": key, "participantIds": participant_ids, "createdAt": now}, "$set": {"updatedAt": now}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return {"_id": str(conversation["_id"]), "partner": _person_summary(db.users.find_one({"_id": recipient_oid}, {"name": 1, "email": 1, "role": 1, "roleName": 1, "accessRoleName": 1}))}


@router.get("/conversations/{conversation_id}/messages")
def list_messages(
    conversation_id: str,
    before: str = "",
    current_user=Depends(get_current_user),
):
    conversation, user_oid = _require_conversation(conversation_id, current_user)
    now = datetime.now(timezone.utc)
    db.chatMessages.update_many(
        {"conversationId": conversation["_id"], "senderId": {"$ne": user_oid}, "readBy": {"$ne": user_oid}},
        {
            "$addToSet": {"readBy": user_oid},
            "$set": {f"seenAtByUser.{user_oid}": now},
        },
    )
    query = {"conversationId": conversation["_id"]}
    if before:
        anchor_id = _parse_id(before, "Message")
        anchor = db.chatMessages.find_one(
            {"_id": anchor_id, "conversationId": conversation["_id"]},
            {"createdAt": 1},
        )
        if not anchor:
            raise HTTPException(status_code=404, detail="Message not found in this conversation.")
        query["$or"] = [
            {"createdAt": {"$lt": anchor["createdAt"]}},
            {"createdAt": anchor["createdAt"], "_id": {"$lt": anchor_id}},
        ]

    messages = list(db.chatMessages.find(query).sort([("createdAt", -1), ("_id", -1)]).limit(101))
    has_more = len(messages) > 100
    messages = messages[:100]
    messages.reverse()
    return {
        "messages": [_serialize_message(message, conversation["_id"]) for message in messages],
        "hasMore": has_more,
    }


def _save_message(conversation, sender, text, attachment=None):
    content = str(text or "").strip()
    if not content and not attachment:
        raise HTTPException(status_code=400, detail="Write a message or attach a file.")
    if len(content) > 5000:
        raise HTTPException(status_code=400, detail="Messages can be up to 5,000 characters.")
    sender_oid = _user_id(sender)
    now = datetime.now(timezone.utc)
    message = {
        "conversationId": conversation["_id"],
        "senderId": sender_oid,
        "senderName": sender.get("name") or sender.get("email") or "User",
        "text": content,
        "attachment": attachment,
        "readBy": [sender_oid],
        "createdAt": now,
    }
    inserted = db.chatMessages.insert_one(message)
    message["_id"] = inserted.inserted_id
    preview = content or (f"File: {attachment.get('fileName')}" if attachment else "")
    db.chatConversations.update_one({"_id": conversation["_id"]}, {"$set": {"updatedAt": now, "lastMessage": preview}})
    return _serialize_message(message, conversation["_id"])


@router.post("/conversations/{conversation_id}/messages")
def send_message(conversation_id: str, payload: SendMessagePayload, current_user=Depends(get_current_user)):
    conversation, _ = _require_conversation(conversation_id, current_user)
    return _save_message(conversation, current_user, payload.text)


@router.post("/conversations/{conversation_id}/attachments")
async def send_attachment(
    conversation_id: str,
    file: UploadFile = File(...),
    text: str = Form(""),
    current_user=Depends(get_current_user),
):
    conversation, _ = _require_conversation(conversation_id, current_user)
    original_name = os.path.basename(str(file.filename or "shared-file").replace("\\", "/")).replace("\x00", "")
    extension = os.path.splitext(original_name)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="This file type cannot be shared in chat.")
    contents = await file.read(MAX_DIRECT_ATTACHMENT_BYTES + 1)
    if not contents:
        raise HTTPException(status_code=400, detail="The selected file is empty.")
    if len(contents) > MAX_DIRECT_ATTACHMENT_BYTES:
        raise HTTPException(status_code=413, detail="Use the chunked upload for files larger than 4 MB.")
    if len(str(text or "").strip()) > 5000:
        raise HTTPException(status_code=400, detail="Messages can be up to 5,000 characters.")

    file_name = re.sub(r"[\r\n\t]", " ", original_name).strip()[:180] or "shared-file"
    content_type = mimetypes.guess_type(file_name)[0] or file.content_type or "application/octet-stream"
    grid_id = FILES.put(contents, filename=file_name, content_type=content_type, metadata={"conversationId": str(conversation["_id"])})
    try:
        return _save_message(conversation, current_user, text, {
            "gridFsId": grid_id,
            "fileName": file_name,
            "size": len(contents),
            "contentType": content_type,
        })
    except Exception:
        FILES.delete(grid_id)
        raise


@router.post("/conversations/{conversation_id}/attachments/uploads")
def start_attachment_upload(
    conversation_id: str,
    payload: StartAttachmentUploadPayload,
    current_user=Depends(get_current_user),
):
    conversation, user_oid = _require_conversation(conversation_id, current_user)
    original_name = os.path.basename(str(payload.fileName or "shared-file").replace("\\", "/")).replace("\x00", "")
    extension = os.path.splitext(original_name)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="This file type cannot be shared in chat.")
    if len(payload.text.strip()) > 5000:
        raise HTTPException(status_code=400, detail="Messages can be up to 5,000 characters.")

    now = datetime.now(timezone.utc)
    _cleanup_expired_uploads(now)
    upload_id = ObjectId()
    file_name = re.sub(r"[\r\n\t]", " ", original_name).strip()[:180] or "shared-file"
    chunk_count = (payload.size + UPLOAD_CHUNK_BYTES - 1) // UPLOAD_CHUNK_BYTES
    db.chatUploadSessions.insert_one({
        "_id": upload_id,
        "conversationId": conversation["_id"],
        "userId": user_oid,
        "fileName": file_name,
        "size": payload.size,
        "contentType": mimetypes.guess_type(file_name)[0] or payload.contentType or "application/octet-stream",
        "text": payload.text,
        "chunkCount": chunk_count,
        "createdAt": now,
        "expiresAt": now + UPLOAD_SESSION_TTL,
    })
    return {"uploadId": str(upload_id), "chunkSize": UPLOAD_CHUNK_BYTES, "chunkCount": chunk_count}


@router.post("/conversations/{conversation_id}/attachments/uploads/{upload_id}/chunks")
async def upload_attachment_chunk(
    conversation_id: str,
    upload_id: str,
    chunkIndex: int = Form(...),
    file: UploadFile = File(...),
    current_user=Depends(get_current_user),
):
    conversation, user_oid = _require_conversation(conversation_id, current_user)
    session = _get_upload_session(upload_id, conversation, user_oid)
    if chunkIndex < 0 or chunkIndex >= session["chunkCount"]:
        raise HTTPException(status_code=400, detail="Invalid upload chunk number.")

    contents = await file.read(UPLOAD_CHUNK_BYTES + 1)
    expected_size = min(UPLOAD_CHUNK_BYTES, session["size"] - chunkIndex * UPLOAD_CHUNK_BYTES)
    if len(contents) != expected_size:
        raise HTTPException(status_code=400, detail="The uploaded chunk has an invalid size.")

    grid_id = FILES.put(
        contents,
        filename=f"chat-upload-{upload_id}-{chunkIndex}",
        metadata={"chatUploadId": str(upload_id), "chunkIndex": chunkIndex},
    )
    key = {"uploadId": session["_id"], "chunkIndex": chunkIndex}
    previous = db.chatUploadChunks.find_one(key, {"gridFsId": 1})
    try:
        db.chatUploadChunks.update_one(key, {"$set": {"gridFsId": grid_id, "size": len(contents)}}, upsert=True)
    except Exception:
        FILES.delete(grid_id)
        raise
    if previous:
        try:
            FILES.delete(previous["gridFsId"])
        except gridfs.errors.NoFile:
            pass
    return {"chunkIndex": chunkIndex, "received": len(contents)}


@router.post("/conversations/{conversation_id}/attachments/uploads/{upload_id}/complete")
def complete_attachment_upload(
    conversation_id: str,
    upload_id: str,
    current_user=Depends(get_current_user),
):
    conversation, user_oid = _require_conversation(conversation_id, current_user)
    session = _get_upload_session(upload_id, conversation, user_oid)
    chunks = list(db.chatUploadChunks.find({"uploadId": session["_id"]}).sort("chunkIndex", 1))
    expected_indexes = list(range(session["chunkCount"]))
    if [chunk["chunkIndex"] for chunk in chunks] != expected_indexes:
        raise HTTPException(status_code=409, detail="Some file parts have not finished uploading.")
    if sum(int(chunk.get("size") or 0) for chunk in chunks) != session["size"]:
        raise HTTPException(status_code=409, detail="The uploaded file size does not match.")

    contents = bytearray()
    for chunk in chunks:
        try:
            contents.extend(FILES.get(chunk["gridFsId"]).read())
        except gridfs.errors.NoFile:
            raise HTTPException(status_code=409, detail="An uploaded file part is missing. Please retry.")
    if len(contents) != session["size"]:
        raise HTTPException(status_code=409, detail="The uploaded file could not be assembled.")

    grid_id = FILES.put(
        bytes(contents),
        filename=session["fileName"],
        content_type=session["contentType"],
        metadata={"conversationId": str(conversation["_id"])},
    )
    try:
        message = _save_message(conversation, current_user, session.get("text") or "", {
            "gridFsId": grid_id,
            "fileName": session["fileName"],
            "size": session["size"],
            "contentType": session["contentType"],
        })
    except Exception:
        FILES.delete(grid_id)
        raise
    _delete_upload_chunks(session["_id"])
    db.chatUploadSessions.delete_one({"_id": session["_id"]})
    return message


@router.get("/messages/{message_id}/attachment")
def download_attachment(message_id: str, current_user=Depends(get_current_user)):
    message_oid = _parse_id(message_id, "Message")
    message = db.chatMessages.find_one({"_id": message_oid, "attachment.gridFsId": {"$exists": True}})
    if not message:
        raise HTTPException(status_code=404, detail="Shared file not found.")
    _require_conversation(str(message["conversationId"]), current_user)
    attachment = message["attachment"]
    try:
        stored_file = FILES.get(attachment["gridFsId"])
        contents = stored_file.read()
    except gridfs.errors.NoFile:
        raise HTTPException(status_code=404, detail="Shared file is no longer available.")
    filename = attachment.get("fileName") or stored_file.filename or "shared-file"
    media_type = attachment.get("contentType") or stored_file.content_type or "application/octet-stream"
    headers = {
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename, safe='')}",
        "Content-Length": str(len(contents)),
        "Cache-Control": "private, no-store",
    }
    return StreamingResponse(io.BytesIO(contents), media_type=media_type, headers=headers)


@router.get("/messages/{message_id}/attachment/chunk")
def download_attachment_chunk(
    message_id: str,
    offset: int = Query(ge=0),
    size: int = Query(default=UPLOAD_CHUNK_BYTES, ge=1, le=UPLOAD_CHUNK_BYTES),
    current_user=Depends(get_current_user),
):
    message_oid = _parse_id(message_id, "Message")
    message = db.chatMessages.find_one({"_id": message_oid, "attachment.gridFsId": {"$exists": True}})
    if not message:
        raise HTTPException(status_code=404, detail="Shared file not found.")
    _require_conversation(str(message["conversationId"]), current_user)
    attachment = message["attachment"]
    try:
        stored_file = FILES.get(attachment["gridFsId"])
    except gridfs.errors.NoFile:
        raise HTTPException(status_code=404, detail="Shared file is no longer available.")
    if offset >= stored_file.length:
        raise HTTPException(status_code=416, detail="The requested file range is outside this attachment.")

    chunk_length = min(size, stored_file.length - offset)
    stored_file.seek(offset)
    contents = stored_file.read(chunk_length)
    end = offset + len(contents) - 1
    headers = {
        "Accept-Ranges": "bytes",
        "Content-Range": f"bytes {offset}-{end}/{stored_file.length}",
        "Content-Length": str(len(contents)),
        "Cache-Control": "private, no-store",
    }
    media_type = attachment.get("contentType") or stored_file.content_type or "application/octet-stream"
    return Response(content=contents, status_code=206, media_type=media_type, headers=headers)
