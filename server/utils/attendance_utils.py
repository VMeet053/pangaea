"""Reusable attendance helpers (auto clock-in / clock-out).

Safe to import from any module — no route or middleware dependencies.
"""
from __future__ import annotations

from datetime import datetime, time, timedelta, timezone
from typing import Tuple

from bson import ObjectId

from utils.db import db


# India has no daylight-saving adjustment, so a fixed IST offset avoids
# requiring the optional tzdata package on Windows deployments.
BUSINESS_TIMEZONE = timezone(timedelta(hours=5, minutes=30), name="IST")
AUTO_CLOCK_OUT_TIME = time(18, 0)
BREAK_DURATION_MS = 30 * 60 * 1000


def complete_expired_breaks() -> int:
    """Persist completion at the deadline, even when the browser is closed."""
    now = datetime.now(timezone.utc)
    result = db.attendanceRecords.update_many(
        {"breaks": {"$elemMatch": {
            "endAt": None, "startAt": {"$lte": now - timedelta(minutes=30)},
        }}},
        [{"$set": {"breaks": {"$map": {
            "input": "$breaks", "as": "pause",
            "in": {"$cond": [
                {"$and": [
                    {"$eq": [{"$ifNull": ["$$pause.endAt", None]}, None]},
                    {"$lte": [{"$add": ["$$pause.startAt", BREAK_DURATION_MS]}, now]},
                ]},
                {"$mergeObjects": ["$$pause", {"endAt": {"$add": ["$$pause.startAt", BREAK_DURATION_MS]}}]},
                "$$pause",
            ]},
        }}}}],
    )
    return result.modified_count


def clock_out_update(out_at: datetime, source: str) -> list:
    """Close attendance and any running break in one atomic update."""
    return [{"$set": {
        "checkOutAt": out_at,
        "autoOutSource": source,
        "breaks": {"$map": {
            "input": {"$ifNull": ["$breaks", []]},
            "as": "pause",
            "in": {"$mergeObjects": ["$$pause", {
                "endAt": {"$ifNull": ["$$pause.endAt", {"$min": [out_at, {"$add": ["$$pause.startAt", BREAK_DURATION_MS]}]}]}
            }]},
        }},
    }}]


def auto_clock_out_all_open_attendance() -> int:
    """Close every open attendance record at 6:00 PM India time.

    This is deliberately server-side, so it works even if the employee has
    closed the browser or has not logged out.  Records found after a restart
    are still closed at the scheduled 6 PM timestamp, not at restart time.
    """
    complete_expired_breaks()
    local_now = datetime.now(BUSINESS_TIMEZONE)
    if local_now.time() < AUTO_CLOCK_OUT_TIME:
        return 0

    work_date = local_now.strftime("%Y-%m-%d")
    scheduled_out_at = local_now.replace(
        hour=AUTO_CLOCK_OUT_TIME.hour,
        minute=AUTO_CLOCK_OUT_TIME.minute,
        second=0,
        microsecond=0,
    ).astimezone(timezone.utc)
    result = db.attendanceRecords.update_many(
        {
            "workDate": work_date,
            "checkInAt": {"$ne": None},
            "checkOutAt": None,
        },
        clock_out_update(scheduled_out_at, "scheduled_6pm"),
    )
    return result.modified_count


def auto_clock_in_user(user_id: ObjectId, source: str = "manual") -> Tuple[bool, str]:
    """Clock the user in for today if not already clocked in.

    Returns a tuple (did_update: bool, message: str).
    Never raises — safe to call from login flows.
    """
    local_now = datetime.now(BUSINESS_TIMEZONE)
    if local_now.time() >= AUTO_CLOCK_OUT_TIME:
        return False, "Attendance is closed after 6:00 PM."

    today = local_now.strftime("%Y-%m-%d")
    record = db.attendanceRecords.find_one({"userId": user_id, "workDate": today})

    if record and record.get("checkInAt"):
        return False, f"Already clocked in today (source: {source})."

    now = datetime.now(timezone.utc)
    if record:
        db.attendanceRecords.update_one(
            {"_id": record["_id"]},
            {"$set": {"checkInAt": now, "autoSource": source}},
        )
    else:
        db.attendanceRecords.insert_one(
            {
                "userId": user_id,
                "workDate": today,
                "checkInAt": now,
                "checkOutAt": None,
                "approvalStatus": "PENDING",
                "autoSource": source,
                "createdAt": now,
            }
        )
    return True, f"Clocked in automatically via {source}."


def auto_clock_out_user(user_id: ObjectId, source: str = "manual") -> Tuple[bool, str]:
    """Clock the user out for today if an open check-in exists.

    Returns a tuple (did_update: bool, message: str).
    Never raises — safe to call from logout flows.
    """
    today = datetime.now(BUSINESS_TIMEZONE).strftime("%Y-%m-%d")
    record = db.attendanceRecords.find_one({"userId": user_id, "workDate": today})

    if not record or not record.get("checkInAt"):
        return False, "No open check-in found to clock out."
    if record.get("checkOutAt"):
        return False, "Already clocked out today."

    now = datetime.now(timezone.utc)
    db.attendanceRecords.update_one(
        {"_id": record["_id"], "checkOutAt": None},
        clock_out_update(now, source),
    )
    return True, f"Clocked out automatically via {source}."
