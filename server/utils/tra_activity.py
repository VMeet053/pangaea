from datetime import datetime, timezone

from bson import ObjectId

from utils.db import db


def is_tra_lead(lead):
    """Check the lead's selected service fields for a TRA service."""
    if not lead:
        return False
    values = [lead.get("preferredVisa"), lead.get("serviceType"), lead.get("visaType")]
    for service in lead.get("services") or []:
        if isinstance(service, dict):
            values.extend((service.get("serviceType"), service.get("preferredVisa"), service.get("visaType")))
        elif isinstance(service, str):
            values.append(service)
    return any("TRA" in str(value).upper() for value in values if value)


def log_tra_activity(lead_id, user_id, body, activity_type="TRA_ACTIVITY", tra_stage=None):
    activity = {
        "leadId": ObjectId(str(lead_id)),
        "userId": ObjectId(str(user_id)) if user_id else None,
        "type": activity_type,
        "body": body,
        "createdAt": datetime.now(timezone.utc),
    }
    if tra_stage:
        activity["traStage"] = tra_stage
    db.activities.insert_one(activity)
