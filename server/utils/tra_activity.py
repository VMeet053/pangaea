from datetime import datetime, timezone

from bson import ObjectId

from utils.db import db


_TRA_ASSESSMENT_BODIES = {
    "tratradesrecognitionaustralia",
    "tratrades",
}


def normalize_assessment_body(value):
    return "".join(character for character in str(value or "").casefold() if character.isalnum())


def is_tra_assessment_body(value):
    return normalize_assessment_body(value) in _TRA_ASSESSMENT_BODIES


def get_assessment_service_type(body):
    return "TRA" if is_tra_assessment_body(body) else "Skill Assessment"


def is_tra_lead(lead):
    """Return whether a lead has one of the two TRA-specific assessment bodies."""
    if not lead:
        return False

    sources = [lead, lead.get("traDetails")]
    services = lead.get("services") or []
    if isinstance(services, list):
        sources.extend(service for service in services if isinstance(service, dict))
    return any(
        is_tra_assessment_body(
            source.get("skillsAssessmentBody")
            or source.get("assessmentBody")
            or source.get("mainAssessment")
        )
        for source in sources
        if isinstance(source, dict)
    )


def log_tra_activity(lead_id, user_id, body, activity_type="TRA_ACTIVITY", service_index=None):
    activity = {
        "leadId": ObjectId(str(lead_id)),
        "userId": ObjectId(str(user_id)) if user_id else None,
        "type": activity_type,
        "body": body,
        "createdAt": datetime.now(timezone.utc),
    }
    if service_index is not None:
        activity["serviceIndex"] = service_index
    db.activities.insert_one(activity)
