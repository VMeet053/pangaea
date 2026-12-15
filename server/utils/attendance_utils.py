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


def as_utc(value: datetime) -> datetime:
    """PyMongo returns UTC datetimes without timezone information by default."""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def finish_break(record_id, index: int, start: datetime, end: datetime, require_open=False) -> bool:
    """Close one unchanged break using updates supported by DocumentDB."""
    field = f"breaks.{index}"
    query = {"_id": record_id, f"{field}.startAt": start, f"{field}.endAt": None}
    if require_open:
        query["checkOutAt"] = None
    deadline = as_utc(start) + timedelta(milliseconds=BREAK_DURATION_MS)
    result = db.attendanceRecords.update_one(query, {"$set": {f"{field}.endAt": min(as_utc(end), deadline)}})
    return bool(result.modified_count)


def complete_expired_breaks() -> int:
    """Persist completion at the deadline without aggregation update pipelines."""
    cutoff = datetime.now(timezone.utc) - timedelta(milliseconds=BREAK_DURATION_MS)
    records = db.attendanceRecords.find(
        {"breaks": {"$elemMatch": {"endAt": None, "startAt": {"$lte": cutoff}}}},
        {"breaks": 1},
    )
    count = 0
    for record in records:
        changed = False
        for index, pause in enumerate(record.get("breaks") or []):
            start = pause.get("startAt")
            if isinstance(start, datetime) and not pause.get("endAt") and as_utc(start) <= cutoff:
                changed = finish_break(record["_id"], index, start, start + timedelta(milliseconds=BREAK_DURATION_MS)) or changed
        count += int(changed)
    return count


def close_attendance_record(record: dict, out_at: datetime, source: str) -> bool:
    """Close attendance and its running breaks if the record has not changed."""
    query = {"_id": record["_id"], "checkOutAt": None}
    query["breaks"] = record["breaks"] if "breaks" in record else {"$exists": False}
    updates = {"checkOutAt": out_at, "autoOutSource": source}
    for index, pause in enumerate(record.get("breaks") or []):
        start = pause.get("startAt")
        if isinstance(start, datetime) and not pause.get("endAt"):
            updates[f"breaks.{index}.endAt"] = min(as_utc(out_at), as_utc(start) + timedelta(milliseconds=BREAK_DURATION_MS))
    return bool(db.attendanceRecords.update_one(query, {"$set": updates}).modified_count)


def auto_clock_out_all_open_attendance() -> int:
    """Close every open attendance record at 6:00 PM India time.

    This is deliberately server-side, so it works even if the employee has
    closed the browser or has not logged out.  Records found after a restart
    are still closed at the scheduled 6 PM timestamp, not at restart time.
    """
    complete_expired_breaks()
    local_now = datetime.now(BUSINESS_TIMEZONE)
    work_date = local_now.strftime("%Y-%m-%d")
    date_filter = {"$lte" if local_now.time() >= AUTO_CLOCK_OUT_TIME else "$lt": work_date}
    records = db.attendanceRecords.find(
        {
            "workDate": date_filter,
            "checkInAt": {"$ne": None},
            "checkOutAt": None,
        }
    )
    count = 0
    for record in records:
        try:
            day = datetime.strptime(record["workDate"], "%Y-%m-%d").date()
        except (KeyError, TypeError, ValueError):
            continue
        scheduled_out_at = datetime.combine(day, AUTO_CLOCK_OUT_TIME, BUSINESS_TIMEZONE).astimezone(timezone.utc)
        count += int(close_attendance_record(record, scheduled_out_at, "scheduled_6pm"))
    return count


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
    for _ in range(3):
        record = db.attendanceRecords.find_one({"userId": user_id, "workDate": today})
        if not record or not record.get("checkInAt"):
            return False, "No open check-in found to clock out."
        if record.get("checkOutAt"):
            return False, "Already clocked out today."
        if close_attendance_record(record, datetime.now(timezone.utc), source):
            return True, f"Clocked out automatically via {source}."
    return False, "Attendance changed. Please retry clock out."
