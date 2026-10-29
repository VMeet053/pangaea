"""EOI tracking, evidence verification, points monitoring and review alerts."""
import calendar
import hmac
import json
import math
import os
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
from html import escape
from urllib.parse import quote

import gridfs
import requests
from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Body, Depends, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.responses import Response

from middleware.auth import get_current_user, get_lead_scope_query
from utils.db import db
from utils.email_utils import send_reminder_email


router = APIRouter(prefix="/api/eoi/tracking", tags=["eoi-tracking"])
ALLOWED_ROLES = {"CEO", "DIRECTOR", "BRANCH_ADMIN", "ADMIN"}
MAX_EVIDENCE_BYTES = 20 * 1024 * 1024
VERIFICATION_STATUSES = {"Missing", "Uploaded", "Under review", "Verified", "Rejected", "Superseded"}
SUBCLASSES = {"189", "190", "491"}
REMINDER_DAYS = [180, 90, 60, 30, 14, 7, 1]
EOI_STATUSES = {"Draft", "Submitted", "Active", "Invited", "Application lodged", "Expired", "Withdrawn", "EOI submitted"}

DEFAULT_RULES = {
    "version": "1.0.0",
    "effectiveFrom": "2025-08-07",
    "minimumPoints": 65,
    "eoiActiveDays": 730,
    "invitationDeadlineDays": 60,
    "reminderDays": REMINDER_DAYS,
    "agePoints": {"18-24": 25, "25-32": 30, "33-39": 25, "40-44": 15},
    "englishPoints": {"Competent": 0, "Proficient": 10, "Superior": 20},
    "qualifyingPassportCountries": ["Canada", "Ireland", "New Zealand", "United Kingdom", "UK", "United States of America", "United States", "United States (USA)", "United States of America (USA)", "USA", "US"],
    "employmentPoints": {
        "overseas": {"1-3": 0, "3-5": 5, "5-8": 10, "8+": 15},
        "australian": {"1-3": 5, "3-5": 10, "5-8": 15, "8+": 20},
        "combinedCap": 20,
    },
    "educationPoints": {"recognisedDoctorate": 20, "recognisedBachelorOrHigher": 15, "eligibleTradeOrDiploma": 10},
    "additionalPoints": {"professionalYear": 5, "communityLanguage": 5, "australianStudy": 5, "regionalStudy": 5, "specialistEducation": 10},
    "partnerPoints": {"skilledPartner": 10, "competentEnglishOnly": 5, "noPartnerOrAustralianPartner": 10},
    "nominationPoints": {"189": 0, "190": 5, "491": 15},
    "notificationChannels": {"email": False, "sms": False},
    "sourceUrls": ["https://immi.homeaffairs.gov.au/", "https://www.legislation.gov.au/"],
}


class TrackingPayload(dict):
    """Marker for payload normalization without imposing a rigid schema on evolving claims."""


def _require_access(user):
    if user.get("role") not in ALLOWED_ROLES:
        raise HTTPException(status_code=403, detail="EOI tracking access required")


def _now():
    return datetime.now(timezone.utc)


def _as_date(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def _flag(value):
    if isinstance(value, bool):
        return value
    return str(value or "").strip().casefold() in {"1", "true", "yes", "verified", "approved"}


def _integer(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError, OverflowError):
        return default


def _iso(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return value


def _json_safe(value):
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, list):
        return [_json_safe(item) for item in value]
    if isinstance(value, dict):
        return {key: _json_safe(item) for key, item in value.items() if key != "_id" or not isinstance(item, ObjectId)}
    return value


def _visible_leads(user):
    _require_access(user)
    return list(db.leads.find(get_lead_scope_query(user), {"_id": 1}))


def _record_query(user):
    lead_ids = [lead["_id"] for lead in _visible_leads(user)]
    return {"leadId": {"$in": lead_ids}}


def _get_record(record_id, user):
    try:
        oid = ObjectId(record_id)
    except (InvalidId, TypeError, ValueError):
        raise HTTPException(status_code=404, detail="EOI tracking record not found")
    record = db.eoiTracking.find_one({"_id": oid, **_record_query(user)})
    if not record:
        raise HTTPException(status_code=404, detail="EOI tracking record not found")
    return record


def _get_lead(lead_id, user):
    try:
        oid = ObjectId(str(lead_id))
    except (InvalidId, TypeError, ValueError):
        raise HTTPException(status_code=404, detail="Client not found")
    lead = db.leads.find_one({"_id": oid, **get_lead_scope_query(user)})
    if not lead:
        raise HTTPException(status_code=404, detail="Client not found or access denied")
    return lead


def _serialize(record):
    result = dict(record)
    result["_id"] = str(record["_id"])
    result["leadId"] = str(record.get("leadId", ""))
    result["assignedTo"] = str(record.get("assignedTo", "")) if record.get("assignedTo") else ""
    result["evidence"] = record.get("evidence") or []
    result["claims"] = record.get("claims") or []
    result["subclasses"] = record.get("subclasses") or []
    result["submittedPoints"] = record.get("submittedPoints") or {}
    return _json_safe(result)


def _rule_set(as_of=None):
    target = _as_date(as_of) or _now().date()
    rules = db.eoiTrackingRules.find_one({"effectiveFrom": {"$lte": target.isoformat()}}, sort=[("effectiveFrom", -1), ("createdAt", -1)])
    return {**DEFAULT_RULES, **(rules.get("rules") or {})} if rules else dict(DEFAULT_RULES)


def _age_on(dob, on_date):
    birth = _as_date(dob)
    if not birth or not on_date:
        return None
    try:
        anniversary = birth.replace(year=on_date.year)
    except ValueError:  # February 29 in a non-leap year: use the final day of February.
        anniversary = date(on_date.year, 2, 28)
    return on_date.year - birth.year - (on_date < anniversary)


def _add_years(source_date, years):
    try:
        return source_date.replace(year=source_date.year + years)
    except ValueError:
        return date(source_date.year + years, 2, 28)


def _add_months(source_date, months):
    month_index = source_date.year * 12 + source_date.month - 1 + months
    year, month = divmod(month_index, 12)
    return date(year, month + 1, min(source_date.day, calendar.monthrange(year, month + 1)[1]))


def _age_points(age, rules):
    age_rules = rules.get("agePoints") or DEFAULT_RULES["agePoints"]
    if age is None:
        return 0
    if 18 <= age <= 24:
        return int(age_rules.get("18-24", 25))
    if 25 <= age <= 32:
        return int(age_rules.get("25-32", 30))
    if 33 <= age <= 39:
        return int(age_rules.get("33-39", 25))
    if 40 <= age <= 44:
        return int(age_rules.get("40-44", 15))
    return 0


def _claim_expiry_date(claim):
    details = claim.get("details") or {}
    expiry_dates = [_as_date(value) for value in (
        claim.get("validUntil"), details.get("statedExpiryDate"), details.get("migrationValidUntil"),
        details.get("providerValidUntil"), details.get("expiresAt"), details.get("expiryDate"), details.get("passportExpiryDate"),
    )]
    if claim.get("category") == "skillsAssessment":
        assessed_on = _as_date(details.get("assessmentDate"))
        if assessed_on:
            expiry_dates.append(_add_years(assessed_on, 3))
    expiry_dates = [value for value in expiry_dates if value]
    return min(expiry_dates) if expiry_dates else None


def _is_verified(claim, on_date):
    if (claim.get("verificationStatus") or "Missing") != "Verified":
        return False
    if not claim.get("evidenceIds"):
        return False
    details = claim.get("details") or {}
    if claim.get("category") == "skillsAssessment":
        assessed_on = _as_date(details.get("assessmentDate"))
        if not assessed_on or (details.get("outcome") or "").casefold() not in {"suitable", "positive"}:
            return False
    starts = _as_date(claim.get("validFrom") or details.get("validFrom"))
    # Both the provider's result validity and the migration-validity window are tracked;
    # use the earliest applicable end date for points at the selected assessment stage.
    ends = _claim_expiry_date(claim)
    if (starts and starts > on_date) or (ends and ends < on_date):
        return False
    if (claim.get("category") or "") == "english" and claim.get("details", {}).get("level") not in {"Competent", "Proficient", "Superior"}:
        return False
    if claim.get("category") == "english":
        english_details = claim.get("details") or {}
        if english_details.get("evidenceType") == "qualifyingPassport":
            qualifying_countries = {str(value).casefold() for value in DEFAULT_RULES["qualifyingPassportCountries"]}
            passport_country = str(english_details.get("passportCountry") or "").casefold()
            passport_expiry = _as_date(english_details.get("passportExpiryDate"))
            if english_details.get("level") != "Competent" or passport_country not in qualifying_countries or not passport_expiry or passport_expiry < on_date:
                return False
        elif not (_as_date(english_details.get("testDate")) and english_details.get("reportNumber") and _as_date(english_details.get("providerValidUntil")) and _as_date(english_details.get("migrationValidUntil"))):
            return False
    return True


def _union_service_years(claims, on_date):
    window_start = _add_years(on_date, -10)
    intervals = []
    for claim in claims:
        details = claim.get("details") or {}
        if not _is_verified(claim, on_date) or not details.get("periodApproved"):
            continue
        if _integer(details.get("hoursPerWeek")) < 20 or not _flag(details.get("relatedOccupation")) or not _flag(details.get("paid")) or not _flag(details.get("remunerationVerified")):
            continue
        if str(details.get("country") or "").strip().casefold() in {"australia", "au"} and not _flag(details.get("australianWorkCompliant")):
            continue
        start = _as_date(details.get("startDate"))
        end = _as_date(details.get("endDate"))
        if details.get("ongoing") and not end:
            end = on_date
        if not start or not end or end < window_start or start > on_date:
            continue
        intervals.append((max(start, window_start), min(end, on_date)))
    intervals.sort()
    total_days = 0
    current_start = current_end = None
    for start, end in intervals:
        if current_end is None:
            current_start, current_end = start, end
        elif start <= current_end + timedelta(days=1):
            current_end = max(current_end, end)
        else:
            total_days += (current_end - current_start).days + 1
            current_start, current_end = start, end
    if current_end:
        total_days += (current_end - current_start).days + 1
    if not intervals or not total_days:
        return 0
    virtual_service_end = intervals[0][0] + timedelta(days=total_days)
    return max(0, _age_on(intervals[0][0], virtual_service_end) or 0)


def _employment_score(claims, country, on_date, rules):
    qualifying = []
    for claim in claims:
        details = claim.get("details") or {}
        work_country = str(details.get("country") or "").casefold()
        if not work_country:
            continue
        is_australian = work_country in {"australia", "au"}
        if (is_australian == (country == "australian")
                and claim.get("verificationStatus") == "Verified"
                and _flag(details.get("periodApproved"))):
            qualifying.append(claim)
    years = _union_service_years(qualifying, on_date)
    bands = (rules.get("employmentPoints") or {}).get(country, {})
    if years < 1:
        return 0, years
    if years < 3:
        return int(bands.get("1-3", 0)), years
    if years < 5:
        return int(bands.get("3-5", 0)), years
    if years < 8:
        return int(bands.get("5-8", 0)), years
    return int(bands.get("8+", 0)), years


def _category_points(record, lead, on_date, rules):
    claims = record.get("claims") or []
    categories = {}
    issues = []
    dob = lead.get("dateOfBirth") or lead.get("dob")
    age = _age_on(dob, on_date)
    if age is None:
        categories["Age"] = 0
        issues.append("Date of birth is missing; age points and invitation age eligibility are unknown.")
    else:
        categories["Age"] = _age_points(age, rules)
        if age >= 45:
            issues.append("Applicant must be under 45 on the invitation date.")
        elif age < 18:
            issues.append("Applicant is below the minimum age range for the skilled migration points test.")

    valid_claims = [claim for claim in claims if _is_verified(claim, on_date)]
    english = [claim for claim in valid_claims if claim.get("category") == "english" and claim.get("applicant", "Applicant") == "Applicant"]
    english_claim = max(english, key=lambda item: (rules.get("englishPoints") or {}).get((item.get("details") or {}).get("level"), -1), default=None)
    if not english_claim:
        categories["English"] = 0
        issues.append("Competent English eligibility is unknown; verify valid test or passport evidence.")
    else:
        level = (english_claim.get("details") or {}).get("level") or "Competent"
        categories["English"] = int((rules.get("englishPoints") or {}).get(level, 0))

    employment = [claim for claim in claims if claim.get("category") == "employment"]
    overseas, overseas_years = _employment_score(employment, "overseas", on_date, rules)
    australian, australian_years = _employment_score(employment, "australian", on_date, rules)
    categories["Overseas employment"] = overseas
    categories["Australian employment"] = australian
    cap = int((rules.get("employmentPoints") or {}).get("combinedCap", 20))
    if overseas + australian > cap:
        categories["Employment cap adjustment"] = cap - overseas - australian

    education = [claim for claim in valid_claims if claim.get("category") == "education"]
    education_rules = rules.get("educationPoints") or DEFAULT_RULES["educationPoints"]
    education_points = []
    for claim in education:
        qualification = (claim.get("details") or {}).get("qualificationLevel")
        education_points.append(int(education_rules.get(qualification, 0)))
    categories["Education"] = max(education_points or [0])
    partner_claim = next((claim for claim in valid_claims if claim.get("category") == "partner"), None)
    partner_details = (partner_claim or {}).get("details", {})
    partner_type = partner_details.get("category")
    partner_age = _age_on(partner_details.get("dateOfBirth"), on_date)
    partner_english = any(claim.get("category") == "english" and claim.get("applicant") == "Partner" and claim.get("details", {}).get("level") in {"Competent", "Proficient", "Superior"} for claim in valid_claims)
    partner_skills = any(claim.get("category") == "skillsAssessment" and claim.get("applicant") == "Partner" for claim in valid_claims)
    partner_accompanies = _flag(partner_details.get("accompanying"))
    partner_is_same_applicant = _flag(partner_details.get("applicantForSameSubclass"))
    partner_is_australian = _flag(partner_details.get("australianCitizenOrPR"))
    partner_competent_only_criteria = partner_english and partner_accompanies and partner_is_same_applicant and not partner_is_australian
    partner_skilled_criteria = (partner_age is not None and partner_age < 45 and partner_skills and partner_english
                                and partner_accompanies and partner_is_same_applicant and not partner_is_australian
                                and _flag(partner_details.get("occupationOnRelevantList")) and _flag(partner_details.get("assessmentNotFor485")))
    relationship_verified = _flag(partner_details.get("relationshipVerified"))
    if partner_type == "skilledPartner" and (not partner_skilled_criteria or not relationship_verified):
        categories["Partner"] = int((rules.get("partnerPoints") or {}).get("competentEnglishOnly", 5)) if partner_competent_only_criteria and relationship_verified else 0
        issues.append("Partner points need reassessment; verify partner age, accompanying status, English and skills assessment.")
    elif partner_type == "competentEnglishOnly":
        categories["Partner"] = int((rules.get("partnerPoints") or {}).get("competentEnglishOnly", 5)) if partner_competent_only_criteria and relationship_verified else 0
        if not partner_competent_only_criteria or not relationship_verified:
            issues.append("Partner competent-English points require a verified relationship, same-subclass accompanying applicant, non-Australian partner and competent English.")
    elif partner_type:
        categories["Partner"] = int((rules.get("partnerPoints") or {}).get(partner_type, 0)) if relationship_verified else 0
        if not relationship_verified:
            issues.append("Partner relationship category must be reviewed and verified.")
    else:
        categories["Partner"] = 0

    additions = rules.get("additionalPoints") or DEFAULT_RULES["additionalPoints"]
    additional_map = {
        "professionalYear": "Professional Year",
        "communityLanguage": "Community language",
        "australianStudy": "Australian study",
        "regionalStudy": "Regional study",
        "specialistEducation": "Specialist education",
    }
    for key, label in additional_map.items():
        verified = [claim for claim in valid_claims if claim.get("category") == key]
        if key == "professionalYear":
            verified = [claim for claim in verified if _within_months(claim.get("details", {}).get("completionDate"), on_date, 48)]
        if key == "communityLanguage":
            verified = [claim for claim in verified if _credential_valid(claim, on_date)]
        if key in {"australianStudy", "regionalStudy"}:
            verified = [claim for claim in verified if _flag((claim.get("details") or {}).get("requirementsVerified"))]
        if key == "specialistEducation":
            verified = [claim for claim in verified if _flag((claim.get("details") or {}).get("researchDoctoralVerified"))]
        categories[label] = int(additions.get(key, 0)) if verified else 0

    skills = [claim for claim in claims if claim.get("category") == "skillsAssessment"]
    valid_skills = [claim for claim in skills if _is_verified(claim, on_date)]
    if not valid_skills:
        issues.append("A valid primary skills assessment is not verified for the assessment date.")
    if partner_type == "skilledPartner" and partner_age is None:
        issues.append("Partner date of birth is missing; partner eligibility is unknown.")
    if not partner_claim:
        issues.append("Relationship and partner category are unknown; do not assume that an unmarried client is single.")

    return categories, issues, {
        "age": age,
        "overseasEmploymentYears": overseas_years,
        "australianEmploymentYears": australian_years,
        "englishLevel": (english_claim or {}).get("details", {}).get("level") or "Unknown",
        "skillsAssessmentValid": bool(valid_skills),
    }


def _within_months(value, on_date, months):
    source = _as_date(value)
    if not source:
        return False
    return source <= on_date <= _add_months(source, months)


def _credential_valid(claim, on_date):
    details = claim.get("details") or {}
    expiry = _as_date(details.get("expiryDate") or claim.get("validUntil"))
    return bool(expiry and expiry >= on_date)


def calculate_record(record, lead, assessment_date, projected_date, rules):
    projected_rules = _rule_set(projected_date)
    outcomes = {}
    for subclass in record.get("subclasses") or []:
        base, issues, factors = _category_points(record, lead, assessment_date, rules)
        # Employment bands are combined under one 20 point ceiling.
        employment_total = base.get("Overseas employment", 0) + base.get("Australian employment", 0)
        cap = int((rules.get("employmentPoints") or {}).get("combinedCap", 20))
        if employment_total > cap:
            base["Employment cap adjustment"] = cap - employment_total
        else:
            base.pop("Employment cap adjustment", None)
        base_total = sum(base.values())
        nomination = _nomination_points(record, subclass, assessment_date, rules)
        submitted = (record.get("submittedPoints") or {}).get(subclass)
        try:
            submitted = int(submitted) if submitted not in (None, "") else None
        except (TypeError, ValueError):
            submitted = None
        effective_total = base_total + nomination
        projected_categories, projected_issues, projected_factors = _category_points(record, lead, projected_date, projected_rules)
        projected_cap = int((projected_rules.get("employmentPoints") or {}).get("combinedCap", 20))
        projected_employment = projected_categories.get("Overseas employment", 0) + projected_categories.get("Australian employment", 0)
        if projected_employment > projected_cap:
            projected_categories["Employment cap adjustment"] = projected_cap - projected_employment
        projected_base = sum(projected_categories.values())
        projected_nomination = _nomination_points(record, subclass, projected_date, projected_rules)
        projected_total = projected_base + projected_nomination
        projected_changes = []
        for category, points in base.items():
            future_points = projected_categories.get(category, 0)
            if points != future_points:
                projected_changes.append(f"{category}: {points} → {future_points} points by {projected_date.isoformat()}.")
        projected_changes.extend(issue for issue in projected_issues if issue not in issues)
        outcomes[subclass] = {
            "categories": base,
            "basePoints": base_total,
            "conditionalNominationPoints": nomination,
            "calculatedPoints": effective_total,
            "submittedPoints": submitted,
            "difference": effective_total - submitted if submitted is not None else None,
            "mismatch": submitted is not None and effective_total != submitted,
            "eligibility": "Review required" if issues else ("Points below threshold" if effective_total < int(rules.get("minimumPoints", 65)) else "Requirements evidenced"),
            "eligibilityIssues": issues,
            "factors": factors,
            "projected": {
                "date": projected_date.isoformat(),
                "categories": projected_categories,
                "basePoints": projected_base,
                "conditionalNominationPoints": projected_nomination,
                "totalPoints": projected_total,
                "rulesVersion": projected_rules.get("version", "1.0.0"),
                "changes": projected_changes,
                "factors": projected_factors,
            },
        }
    return {"assessmentDate": assessment_date.isoformat(), "projectedDate": projected_date.isoformat(), "minimumPoints": int(rules.get("minimumPoints", 65)), "rulesVersion": rules.get("version", "1.0.0"), "subclasses": outcomes}


def _nomination_points(record, subclass, on_date, rules):
    total = 0
    for claim in record.get("claims", []):
        if claim.get("category") != "nomination" or not _is_verified(claim, on_date):
            continue
        details = claim.get("details") or {}
        if str(details.get("approvalStatus") or "").casefold() not in {"approved", "accepted", "verified"}:
            continue
        if subclass == "190" and details.get("pathway") == "state":
            total = max(total, int((rules.get("nominationPoints") or {}).get("190", 5)))
        if subclass == "491" and details.get("pathway") == "state":
            total = max(total, int((rules.get("nominationPoints") or {}).get("491", 15)))
        if subclass == "491" and details.get("pathway") == "family" and _flag(details.get("eligibilityVerified")):
            total = max(total, int((rules.get("nominationPoints") or {}).get("491", 15)))
    return total


def _append_history(record_id, event, user, details=None):
    db.eoiTracking.update_one({"_id": record_id}, {"$push": {"history": {
        "event": event,
        "performedBy": str(user.get("_id")),
        "performedByName": user.get("name") or user.get("email") or "Staff",
        "at": _now(),
        "details": details or {},
    }}})


def _upsert_alert(record, kind, source_id, event_date, title, message, points=None, severity="medium"):
    today = _now().date()
    event_day = _as_date(event_date)
    day_delta = (event_day - today).days if event_day else 0
    reminders = [int(value) for value in (_rule_set().get("reminderDays") or REMINDER_DAYS)]
    intervals = [0] if not event_day else [interval for interval in reminders if day_delta == interval]
    if event_day and day_delta < 0:
        intervals = ["overdue"]
    if not intervals:
        return
    for interval in intervals:
        duplicate_key = {"eoiId": record["_id"], "eventType": kind, "sourceRecordId": str(source_id or ""), "eventDate": event_day.isoformat() if event_day else "", "reminderInterval": interval}
        if db.eoiTrackingAlerts.find_one(duplicate_key):
            continue
        now = _now()
        alert = {
            **duplicate_key,
            "clientId": record["leadId"],
            "clientName": record.get("clientName") or "Unknown client",
            "eoiNumber": record.get("eoiNumber") or "",
            "subclasses": record.get("subclasses") or [],
            "title": title,
            "message": message,
            "points": points or {},
            "severity": severity,
            "status": "Open",
            "assignedTo": record.get("assignedTo") or record.get("createdBy"),
            "dueDate": (today.isoformat() if event_day and event_day < today else event_day.isoformat() if event_day else today.isoformat()),
            "createdAt": now,
        }
        inserted = db.eoiTrackingAlerts.insert_one(alert)
        alert["_id"] = inserted.inserted_id
        _deliver_alert_notifications(alert)


def _deliver_alert_notifications(alert):
    channels = _rule_set().get("notificationChannels") or {}
    if not channels.get("email") and not channels.get("sms"):
        return
    staff = db.users.find_one({"_id": alert.get("assignedTo")}) if alert.get("assignedTo") else None
    results = {}
    if channels.get("email"):
        email = (staff or {}).get("email")
        if email:
            subject = f"EOI review task: {alert.get('title', 'Review required')}"
            text = f"{alert.get('clientName', 'Client')} · EOI {alert.get('eoiNumber') or 'not recorded'}\n{alert.get('message', '')}\nDue: {alert.get('dueDate', 'today')}"
            html = f"<p><strong>{escape(alert.get('clientName') or 'Client')}</strong> · EOI {escape(alert.get('eoiNumber') or 'not recorded')}</p><p>{escape(alert.get('message') or '')}</p><p>Due: {escape(alert.get('dueDate') or 'today')}</p>"
            ok, detail = send_reminder_email(email, subject, html, text)
            results["email"] = {"sent": ok, "detail": detail}
        else:
            results["email"] = {"sent": False, "detail": "Assigned staff member has no email address."}
    if channels.get("sms"):
        account = os.environ.get("TWILIO_ACCOUNT_SID")
        token = os.environ.get("TWILIO_AUTH_TOKEN")
        sender = os.environ.get("TWILIO_FROM_NUMBER")
        phone = (staff or {}).get("phone") or (staff or {}).get("mobile")
        if account and token and sender and phone and str(phone).startswith("+"):
            try:
                response = requests.post(f"https://api.twilio.com/2010-04-01/Accounts/{account}/Messages.json", auth=(account, token), data={"From": sender, "To": phone, "Body": f"EOI task: {alert.get('clientName') or 'Client'} · {alert.get('title')} · Due {alert.get('dueDate')}"}, timeout=10)
                results["sms"] = {"sent": response.ok, "detail": "Accepted by SMS provider." if response.ok else f"SMS provider returned HTTP {response.status_code}."}
            except requests.RequestException:
                results["sms"] = {"sent": False, "detail": "SMS provider did not confirm delivery."}
        else:
            results["sms"] = {"sent": False, "detail": "Configure Twilio credentials and an assigned staff phone in international format."}
    if results:
        db.eoiTrackingAlerts.update_one({"_id": alert["_id"]}, {"$set": {"notificationResults": results}})
        db.eoiNotificationLog.insert_one({"alertId": alert["_id"], "eoiId": alert["eoiId"], "results": results, "createdAt": _now()})


def _refresh_record_alerts(record, lead, result):
    for subclass, outcome in result.get("subclasses", {}).items():
        if outcome.get("mismatch"):
            source = f"submitted-{outcome['submittedPoints']}-calculated-{outcome['calculatedPoints']}"
            _upsert_alert(record, "points-mismatch", source, _now().date(), "SkillSelect points need review", f"Subclass {subclass}: submitted {outcome['submittedPoints']} points; verified CRM calculation is {outcome['calculatedPoints']}.", {"submitted": outcome["submittedPoints"], "calculated": outcome["calculatedPoints"], "difference": outcome["difference"]}, "high")
        if outcome.get("calculatedPoints", 0) < int(result.get("minimumPoints", 65)):
            _upsert_alert(record, "below-threshold", f"subclass-{subclass}-points-{outcome['calculatedPoints']}", _now().date(), "EOI is below the points threshold", f"Subclass {subclass} currently has {outcome['calculatedPoints']} calculated points; {result.get('minimumPoints', 65)} is the configured threshold. Invitation is not guaranteed at or above the threshold.", {"calculated": outcome["calculatedPoints"], "threshold": result.get("minimumPoints", 65)}, "high")
        for issue in outcome.get("eligibilityIssues", []):
            kind = "age-eligibility" if "under 45" in issue else "eligibility-review"
            _upsert_alert(record, kind, f"subclass-{subclass}-{issue}", _now().date(), "Eligibility review required", f"Subclass {subclass}: {issue}", {"calculated": outcome.get("calculatedPoints")}, "critical" if kind == "age-eligibility" else "high")
    for claim in record.get("claims", []):
        if claim.get("verificationStatus") != "Verified":
            continue
        details = claim.get("details") or {}
        expiry = _claim_expiry_date(claim)
        if expiry:
            title = f"{claim.get('title') or claim.get('category') or 'Evidence'} expiry approaching"
            _upsert_alert(record, "evidence-expiry", claim.get("id"), expiry, title, f"Review {claim.get('title') or claim.get('category') or 'this evidence'} before {expiry.isoformat()}.", {"claim": claim.get("title"), "category": claim.get("category"), "points": claim.get("points", 0)}, "high")
        if claim.get("category") == "professionalYear" and _as_date(details.get("completionDate")):
            py_expiry = _add_months(_as_date(details["completionDate"]), 48)
            _upsert_alert(record, "professional-year-expiry", claim.get("id"), py_expiry, "Professional Year points eligibility ending", f"Professional Year points are only available within 48 months after completion ({py_expiry.isoformat()}). Review the EOI before this claim expires.", {"category": "professionalYear", "completionDate": details["completionDate"]}, "high")
        if claim.get("category") == "employment" and _flag(details.get("periodApproved")):
            employment_start = _as_date(details.get("startDate"))
            if employment_start and _integer(details.get("hoursPerWeek")) >= 20 and _flag(details.get("relatedOccupation")) and _flag(details.get("paid")) and _flag(details.get("remunerationVerified")):
                leaves_window = _add_years(employment_start, 10) + timedelta(days=1)
                _upsert_alert(record, "employment-window-expiry", claim.get("id"), leaves_window, "Employment period leaving the 10-year points window", f"The employment period starting {employment_start.isoformat()} will no longer count in the rolling 10-year window after {leaves_window.isoformat()}. Review the projected points and evidence.", {"category": "employment", "startDate": employment_start.isoformat()}, "medium")

    birth = _as_date(lead.get("dateOfBirth") or lead.get("dob"))
    if birth and birth <= _now().date():
        today = _now().date()
        current_age = _age_on(birth, today)
        for milestone, kind, title, message, severity in [
            (25, "age-points-change", "Age points will increase", "The applicant reaches age 25, when age points change from the 18–24 band to the 25–32 band. Recalculate and review the evidence on the birthday.", "medium"),
            (33, "age-points-change", "Age points will decrease", "The applicant reaches age 33, when age points change from the 25–32 band to the 33–39 band. Review submitted and projected EOI points.", "high"),
            (40, "age-points-change", "Age points will decrease", "The applicant reaches age 40, when age points change from the 33–39 band to the 40–44 band. Review submitted and projected EOI points.", "high"),
            (45, "age-eligibility", "Under-45 invitation eligibility deadline", "The applicant reaches age 45 and must receive an invitation before this date to meet the under-45 age criterion. Confirm the date against current Home Affairs rules.", "critical"),
        ]:
            if current_age < milestone:
                milestone_date = _add_years(birth, milestone)
                _upsert_alert(record, kind, f"age-{milestone}", milestone_date, title, message, {"age": milestone}, severity)
    if record.get("status", "Draft") in {"Active", "Submitted", "EOI submitted"}:
        submitted = _as_date(record.get("submissionDate"))
        if submitted:
            expiry = _add_years(submitted, 2) if int(_rule_set().get("eoiActiveDays", 730)) == 730 else submitted + timedelta(days=int(_rule_set().get("eoiActiveDays", 730)))
            _upsert_alert(record, "eoi-expiry", "submission-date", expiry, "EOI expiry approaching", f"EOI remains active for two years from its original submission date ({submitted.isoformat()}); ordinary updates do not reset this date.", {}, "high")
    if str(record.get("status", "")).casefold() == "invited":
        invitation_date = _as_date((record.get("invitation") or {}).get("invitationDate"))
        if invitation_date:
            deadline = _as_date((record.get("invitation") or {}).get("actualDeadline")) or invitation_date + timedelta(days=int(_rule_set().get("invitationDeadlineDays", 60)))
            _upsert_alert(record, "invitation-deadline", "invitation-date", deadline, "Invitation application deadline", f"The invitation was received on {invitation_date.isoformat()}. Review the actual invitation document and lodge by the applicable deadline; 60 days is the configured default.", {"deadline": deadline.isoformat()}, "critical")


def _calculate_and_persist(record, lead, assessment_date=None, projected_date=None, user=None):
    assessment_on = _as_date(assessment_date) or _now().date()
    projection_on = _as_date(projected_date or record.get("projectedDate")) or (assessment_on + timedelta(days=365))
    if projection_on < assessment_on:
        raise HTTPException(status_code=400, detail="Projected date must be on or after the assessment date.")
    result = calculate_record(record, lead, assessment_on, projection_on, _rule_set(assessment_on))
    client_snapshot = {"dateOfBirth": lead.get("dateOfBirth") or lead.get("dob") or "", "citizenship": lead.get("citizenship") or lead.get("nationality") or "", "email": lead.get("email") or "", "phone": lead.get("phone") or "", "relationshipStatus": lead.get("maritalStatus") or lead.get("relationshipStatus") or ""}
    source_updated_at = _iso(lead.get("updatedAt") or lead.get("createdAt"))
    db.eoiTracking.update_one({"_id": record["_id"]}, {"$set": {"clientName": lead.get("fullName") or record.get("clientName") or "Unnamed client", "clientSnapshot": client_snapshot, "clientSourceUpdatedAt": source_updated_at, "calculation": result, "lastCalculatedAt": _now(), "updatedAt": _now()}})
    record["clientSnapshot"] = client_snapshot
    record["clientName"] = lead.get("fullName") or record.get("clientName") or "Unnamed client"
    db.eoiCalculationHistory.insert_one({"eoiId": record["_id"], "leadId": record["leadId"], "calculation": result, "performedBy": str(user.get("_id")) if user else "system", "createdAt": _now()})
    record["calculation"] = result
    record["lastCalculatedAt"] = _now()
    _refresh_record_alerts(record, lead, result)
    return result


def _validate_payload(payload):
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="EOI data must be an object.")
    subclasses = payload.get("subclasses") or []
    if not isinstance(subclasses, list) or not subclasses or any(str(item) not in SUBCLASSES for item in subclasses):
        raise HTTPException(status_code=400, detail="Select at least one subclass: 189, 190 or 491.")
    if str(payload.get("status") or "Draft") not in EOI_STATUSES:
        raise HTTPException(status_code=400, detail="Choose a valid EOI status.")
    claims = payload.get("claims") or []
    if not isinstance(claims, list) or len(claims) > 500:
        raise HTTPException(status_code=400, detail="EOI claims must be a list of up to 500 items.")
    normalized_claims = []
    for claim in claims:
        if not isinstance(claim, dict) or not claim.get("category"):
            raise HTTPException(status_code=400, detail="Every claim needs a category.")
        status = claim.get("verificationStatus") or "Missing"
        if status not in VERIFICATION_STATUSES:
            raise HTTPException(status_code=400, detail=f"Invalid verification status: {status}")
        try:
            claim_points = int(claim.get("points") or 0)
            evidence_ids = claim.get("evidenceIds") or []
            details = claim.get("details") or {}
            if not 0 <= claim_points <= 200 or not isinstance(evidence_ids, list) or not isinstance(details, dict):
                raise ValueError
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Claim points, evidence references or details are invalid.")
        normalized_claims.append({"id": str(claim.get("id") or ObjectId()), "category": str(claim["category"]), "title": str(claim.get("title") or claim["category"]), "applicant": str(claim.get("applicant") or "Applicant"), "points": claim_points, "verificationStatus": status, "verifiedBy": claim.get("verifiedBy") or "", "verifiedAt": claim.get("verifiedAt") or "", "evidenceIds": [str(value) for value in evidence_ids], "validFrom": claim.get("validFrom") or "", "validUntil": claim.get("validUntil") or "", "reviewNotes": str(claim.get("reviewNotes") or ""), "details": details})
    payload["claims"] = normalized_claims
    try:
        points = payload.get("submittedPoints") or {}
        if not isinstance(points, dict) or any(not 0 <= int(value) <= 200 for value in points.values() if value not in (None, "")):
            raise ValueError
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Submitted points must be whole numbers between 0 and 200.")
    return TrackingPayload(payload)


@router.get("/records")
def list_tracking_records(page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=50), current_user=Depends(get_current_user)):
    query = _record_query(current_user)
    total = db.eoiTracking.count_documents(query)
    total_pages = max(1, math.ceil(total / page_size))
    page = min(page, total_pages)
    records = list(db.eoiTracking.find(query).sort("updatedAt", -1).skip((page - 1) * page_size).limit(page_size))
    return {"items": [_serialize(item) for item in records], "total": total, "page": page, "pageSize": page_size, "totalPages": total_pages}


@router.post("/records")
def create_tracking_record(payload: dict = Body(...), current_user=Depends(get_current_user)):
    _require_access(current_user)
    payload = _validate_payload(payload)
    if str(payload.get("status") or "Draft").casefold() == "invited":
        raise HTTPException(status_code=400, detail="Create the record, upload its invitation document, then change the status to Invited to preserve the snapshot.")
    lead = _get_lead(payload.get("leadId"), current_user)
    if payload.get("assignedTo"):
        _validate_assignee(payload["assignedTo"], current_user)
    now = _now()
    record = {
        "leadId": lead["_id"],
        "clientName": lead.get("fullName") or "Unnamed client",
        "clientSnapshot": {"dateOfBirth": lead.get("dateOfBirth") or "", "citizenship": lead.get("citizenship") or lead.get("nationality") or "", "email": lead.get("email") or "", "phone": lead.get("phone") or "", "relationshipStatus": lead.get("maritalStatus") or lead.get("relationshipStatus") or ""},
        "eoiNumber": str(payload.get("eoiNumber") or "").strip(),
        "submissionDate": payload.get("submissionDate") or "",
        "status": payload.get("status") or "Draft",
        "occupation": str(payload.get("occupation") or "").strip(),
        "anzscoCode": str(payload.get("anzscoCode") or "").strip(),
        "anzscoVersion": str(payload.get("anzscoVersion") or "").strip(),
        "subclasses": list(dict.fromkeys(str(value) for value in payload["subclasses"])),
        "statesSelected": payload.get("statesSelected") or [],
        "pathways": payload.get("pathways") or {},
        "latestSkillSelectUpdateDate": payload.get("latestSkillSelectUpdateDate") or "",
        "recordedDate": payload.get("recordedDate") or now.date().isoformat(),
        "submittedPoints": {str(key): int(value) for key, value in (payload.get("submittedPoints") or {}).items() if value not in (None, "")},
        "assignedTo": ObjectId(payload["assignedTo"]) if payload.get("assignedTo") and ObjectId.is_valid(str(payload["assignedTo"])) else current_user["_id"],
        "claims": payload.get("claims") or [],
        "evidence": [],
        "invitation": payload.get("invitation") or {},
        "createdBy": current_user["_id"],
        "createdByName": current_user.get("name") or current_user.get("email") or "Staff",
        "branchId": lead.get("branchId"),
        "country": lead.get("country"),
        "createdAt": now,
        "updatedAt": now,
        "history": [{"event": "EOI created", "performedBy": str(current_user["_id"]), "performedByName": current_user.get("name") or "Staff", "at": now, "details": {"subclasses": payload["subclasses"]}}],
    }
    result = db.eoiTracking.insert_one(record)
    record["_id"] = result.inserted_id
    _calculate_and_persist(record, lead, user=current_user)
    return _serialize(record)


@router.get("/records/{record_id}")
def get_tracking_record(record_id: str, current_user=Depends(get_current_user)):
    record = _get_record(record_id, current_user)
    lead = _get_lead(str(record["leadId"]), current_user)
    _calculate_and_persist(record, lead, user=current_user)
    return _serialize(record)


@router.put("/records/{record_id}")
def update_tracking_record(record_id: str, payload: dict = Body(...), current_user=Depends(get_current_user)):
    record = _get_record(record_id, current_user)
    payload = _validate_payload({**record, **payload})
    lead = _get_lead(str(record["leadId"]), current_user)
    allowed = {"eoiNumber", "submissionDate", "status", "occupation", "anzscoCode", "anzscoVersion", "subclasses", "statesSelected", "pathways", "latestSkillSelectUpdateDate", "recordedDate", "submittedPoints", "claims", "invitation"}
    changes = {key: payload[key] for key in allowed if key in payload}
    if "subclasses" in changes:
        changes["subclasses"] = list(dict.fromkeys(str(value) for value in changes["subclasses"]))
    if "assignedTo" in payload:
        if payload["assignedTo"] in (None, ""):
            changes["assignedTo"] = None
            changes["assignedToName"] = "Unassigned"
        else:
            assignee = _validate_assignee(payload["assignedTo"], current_user)
            changes["assignedTo"] = assignee["_id"]
    if "submittedPoints" in changes:
        # Submitted figures are written only through the explicit SkillSelect-summary confirmation workflow.
        if changes["submittedPoints"] != record.get("submittedPoints", {}):
            raise HTTPException(status_code=400, detail="Use the SkillSelect update confirmation with uploaded evidence to change submitted points.")
    if "claims" in changes:
        evidence_ids = {item.get("id") for item in record.get("evidence", [])}
        for claim in changes["claims"]:
            claim["evidenceIds"] = [str(value) for value in claim.get("evidenceIds", []) if str(value) in evidence_ids]
        before = json.dumps(record.get("claims") or [], sort_keys=True, default=str)
        after = json.dumps(changes["claims"], sort_keys=True, default=str)
        if before != after:
            for claim in changes["claims"]:
                if claim.get("verificationStatus") == "Verified" and not claim.get("verifiedBy"):
                    claim["verifiedBy"] = str(current_user["_id"])
                    claim["verifiedAt"] = _now().isoformat()
            _append_history(record["_id"], "Claims/evidence verification updated", current_user, {"claims": changes["claims"]})
    was_invited = str(record.get("status", "")).casefold() == "invited"
    will_invite = str(changes.get("status", record.get("status", ""))).casefold() == "invited"
    if will_invite and not was_invited:
        if not any((item.get("category") or "").casefold() == "invitation" for item in record.get("evidence", [])):
            raise HTTPException(status_code=400, detail="Upload the invitation document under Invitation evidence before changing the status to Invited.")
        invitation = {**(record.get("invitation") or {}), **(changes.get("invitation") or {})}
        invitation_date = _as_date(invitation.get("invitationDate")) or _now().date()
        invitation["invitationDate"] = invitation_date.isoformat()
        changes["invitation"] = invitation
        snapshot_record = {**record, **changes}
        invitation_calculation = calculate_record(snapshot_record, lead, invitation_date, invitation_date, _rule_set(invitation_date))
        changes["invitationSnapshot"] = {"capturedAt": _now(), "invitationDate": invitation_date.isoformat(), "calculation": invitation_calculation, "submittedPoints": record.get("submittedPoints") or {}, "subclasses": record.get("subclasses") or [], "invitationEvidenceIds": [item.get("id") for item in record.get("evidence", []) if (item.get("category") or "").casefold() == "invitation"]}
    changes["updatedAt"] = _now()
    db.eoiTracking.update_one({"_id": record["_id"]}, {"$set": changes})
    record.update(changes)
    _append_history(record["_id"], "EOI updated", current_user, {"fields": sorted(key for key in changes if key != "updatedAt")})
    _calculate_and_persist(record, lead, user=current_user)
    return _serialize(record)


@router.post("/records/{record_id}/calculate")
def recalculate_tracking_record(record_id: str, payload: dict = Body(default={}), current_user=Depends(get_current_user)):
    record = _get_record(record_id, current_user)
    lead = _get_lead(str(record["leadId"]), current_user)
    result = _calculate_and_persist(record, lead, payload.get("assessmentDate"), payload.get("projectedDate"), current_user)
    _append_history(record["_id"], "Points recalculated", current_user, {"assessmentDate": result["assessmentDate"], "projectedDate": result["projectedDate"], "rulesVersion": result["rulesVersion"]})
    return {"calculation": result}


@router.post("/records/{record_id}/evidence")
async def upload_eoi_evidence(record_id: str, file: UploadFile = File(...), category: str = Form("other"), current_user=Depends(get_current_user)):
    record = _get_record(record_id, current_user)
    filename = file.filename or "evidence.pdf"
    contents = await file.read(MAX_EVIDENCE_BYTES + 1)
    if len(contents) > MAX_EVIDENCE_BYTES:
        raise HTTPException(status_code=413, detail="Evidence file is too large. Maximum size is 20 MB.")
    if not contents:
        raise HTTPException(status_code=400, detail="The evidence file is empty.")
    if category == "skillselect-summary" and (not filename.lower().endswith(".pdf") or b"%PDF-" not in contents[:1024]):
        raise HTTPException(status_code=400, detail="SkillSelect summary evidence must be a valid PDF.")
    now = _now()
    file_id = gridfs.GridFS(db).put(contents, filename=filename, content_type=file.content_type or "application/octet-stream")
    evidence = {"id": str(file_id), "fileName": filename, "contentType": file.content_type or "application/octet-stream", "size": len(contents), "category": category, "uploadedBy": str(current_user["_id"]), "uploadedByName": current_user.get("name") or "Staff", "uploadedAt": now}
    db.eoiTracking.update_one({"_id": record["_id"]}, {"$push": {"evidence": evidence}, "$set": {"updatedAt": now}})
    _append_history(record["_id"], "Evidence uploaded", current_user, {"evidenceId": evidence["id"], "fileName": filename, "category": category})
    return _json_safe(evidence)


@router.get("/records/{record_id}/evidence/{evidence_id}")
def download_eoi_evidence(record_id: str, evidence_id: str, current_user=Depends(get_current_user)):
    record = _get_record(record_id, current_user)
    evidence = next((item for item in record.get("evidence", []) if item.get("id") == evidence_id), None)
    if not evidence:
        raise HTTPException(status_code=404, detail="Evidence file not found")
    try:
        contents = gridfs.GridFS(db).get(ObjectId(evidence_id)).read()
    except (gridfs.errors.NoFile, InvalidId, TypeError):
        raise HTTPException(status_code=404, detail="Evidence file is no longer available")
    filename = evidence.get("fileName", "evidence")
    return Response(contents, media_type=evidence.get("contentType") or "application/octet-stream", headers={"Content-Disposition": f"inline; filename*=UTF-8''{quote(filename)}"})


@router.post("/records/{record_id}/skillselect-update")
async def confirm_skillselect_update(record_id: str, file: UploadFile = File(...), confirmed: bool = Form(True), submitted_points: str = Form("{}"), current_user=Depends(get_current_user)):
    record = _get_record(record_id, current_user)
    if not confirmed:
        raise HTTPException(status_code=400, detail="Staff confirmation is required before recording a SkillSelect update.")
    filename = file.filename or ""
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Upload the updated SkillSelect summary as a PDF.")
    sample = await file.read(1024)
    await file.seek(0)
    if b"%PDF-" not in sample:
        raise HTTPException(status_code=400, detail="The SkillSelect summary does not appear to be a valid PDF.")
    try:
        points = json.loads(submitted_points)
        if not isinstance(points, dict) or set(str(key) for key in points) != set(record.get("subclasses", [])) or any(not 0 <= int(value) <= 200 for value in points.values()):
            raise ValueError
    except (ValueError, TypeError, json.JSONDecodeError):
        raise HTTPException(status_code=400, detail="Enter a whole-number submitted score from 0 to 200 for every subclass on this EOI.")
    evidence = await upload_eoi_evidence(record_id, file, "skillselect-summary", current_user)
    normalized = {str(key): int(value) for key, value in points.items()}
    now = _now()
    db.eoiTracking.update_one({"_id": record["_id"]}, {"$set": {"submittedPoints": normalized, "latestSkillSelectUpdateDate": now.date().isoformat(), "updatedAt": now}, "$push": {"skillSelectUpdates": {"confirmedBy": str(current_user["_id"]), "confirmedByName": current_user.get("name") or "Staff", "confirmedAt": now, "summaryEvidenceId": evidence["id"], "submittedPoints": normalized}}})
    _append_history(record["_id"], "SkillSelect updated and confirmed", current_user, {"submittedPoints": normalized, "summaryEvidenceId": evidence["id"]})
    updated = db.eoiTracking.find_one({"_id": record["_id"]})
    lead = _get_lead(str(record["leadId"]), current_user)
    _calculate_and_persist(updated, lead, user=current_user)
    return _serialize(updated)


def _refresh_daily(user):
    today_key = _now().date().isoformat()
    if user.get("role") == "CEO":
        scope_key = "ceo"
    elif user.get("branchId"):
        scope_key = f"branch:{user.get('branchId')}"
    elif user.get("country"):
        scope_key = f"country:{str(user.get('country')).casefold()}"
    else:
        scope_key = f"user:{user.get('_id')}"
    setting_id = f"dailyRefresh:{scope_key}"
    setting = db.eoiTrackingSettings.find_one({"_id": setting_id})
    run_all = not setting or setting.get("lastRunDate") != today_key
    for record in db.eoiTracking.find(_record_query(user)):
        lead = db.leads.find_one({"_id": record["leadId"]})
        if lead:
            source_updated_at = _iso(lead.get("updatedAt") or lead.get("createdAt"))
            if run_all or source_updated_at != record.get("clientSourceUpdatedAt"):
                _calculate_and_persist(record, lead, user=None)
    if run_all:
        db.eoiTrackingSettings.update_one({"_id": setting_id}, {"$set": {"lastRunDate": today_key, "updatedAt": _now()}}, upsert=True)


@router.get("/alerts")
def list_tracking_alerts(status: str = "open", current_user=Depends(get_current_user)):
    _require_access(current_user)
    _refresh_daily(current_user)
    record_ids = [record["_id"] for record in db.eoiTracking.find(_record_query(current_user), {"_id": 1})]
    query = {"eoiId": {"$in": record_ids}}
    if status == "open":
        query["resolvedAt"] = {"$exists": False}
    elif status == "resolved":
        query["resolvedAt"] = {"$exists": True}
    items = list(db.eoiTrackingAlerts.find(query).sort([("severity", -1), ("dueDate", 1), ("createdAt", -1)]).limit(500))
    return [_json_safe(item) | {"_id": str(item["_id"]), "eoiId": str(item["eoiId"]), "clientId": str(item["clientId"]), "assignedTo": str(item["assignedTo"]) if item.get("assignedTo") else ""} for item in items]


def _get_alert(alert_id, user):
    try:
        oid = ObjectId(alert_id)
    except (InvalidId, TypeError, ValueError):
        raise HTTPException(status_code=404, detail="EOI alert not found")
    alert = db.eoiTrackingAlerts.find_one({"_id": oid})
    if not alert:
        raise HTTPException(status_code=404, detail="EOI alert not found")
    _get_record(str(alert["eoiId"]), user)
    return alert


def _validate_assignee(assignee_id, current_user):
    try:
        target_id = ObjectId(str(assignee_id))
    except (InvalidId, TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Select a valid staff member.")
    target = db.users.find_one({"_id": target_id, "isActive": {"$ne": False}})
    if not target:
        raise HTTPException(status_code=400, detail="The selected staff member is unavailable.")
    if current_user.get("role") == "CEO":
        return target
    same_branch = current_user.get("branchId") and str(target.get("branchId")) == str(current_user.get("branchId"))
    same_country = current_user.get("country") and (target.get("country") or "").casefold() == (current_user.get("country") or "").casefold()
    if str(target["_id"]) != str(current_user["_id"]) and not same_branch and not same_country:
        raise HTTPException(status_code=403, detail="You can only assign this EOI to staff in your branch or country.")
    return target


@router.post("/alerts/{alert_id}/acknowledge")
def acknowledge_alert(alert_id: str, current_user=Depends(get_current_user)):
    alert = _get_alert(alert_id, current_user)
    if alert.get("resolvedAt"):
        raise HTTPException(status_code=400, detail="Resolved alerts cannot be acknowledged again.")
    db.eoiTrackingAlerts.update_one({"_id": alert["_id"]}, {"$set": {"acknowledgedAt": _now(), "acknowledgedBy": str(current_user["_id"]), "acknowledgedByName": current_user.get("name") or "Staff"}})
    return {"message": "Alert acknowledged. It remains open until the required action and evidence are recorded."}


@router.patch("/alerts/{alert_id}")
def update_alert_assignment(alert_id: str, payload: dict = Body(...), current_user=Depends(get_current_user)):
    alert = _get_alert(alert_id, current_user)
    changes = {}
    if "assignedTo" in payload:
        if payload["assignedTo"] in (None, ""):
            changes["assignedTo"] = None
            changes["assignedToName"] = "Unassigned"
        else:
            target = _validate_assignee(payload["assignedTo"], current_user)
            changes["assignedTo"] = target["_id"]
            changes["assignedToName"] = target.get("name") or target.get("email") or "Staff"
    if "dueDate" in payload:
        due_date = _as_date(payload["dueDate"])
        if not due_date:
            raise HTTPException(status_code=400, detail="Enter a valid alert due date.")
        changes["dueDate"] = due_date.isoformat()
    if not changes:
        raise HTTPException(status_code=400, detail="Choose an assignee or due date to update.")
    db.eoiTrackingAlerts.update_one({"_id": alert["_id"]}, {"$set": changes})
    return {"message": "Alert task updated."}


@router.post("/alerts/{alert_id}/resolve")
def resolve_alert(alert_id: str, payload: dict = Body(...), current_user=Depends(get_current_user)):
    alert = _get_alert(alert_id, current_user)
    action = str(payload.get("action") or "").strip()
    evidence_ids = [str(value) for value in payload.get("evidenceIds") or []]
    if not action or not evidence_ids:
        raise HTTPException(status_code=400, detail="Record the action taken and attach at least one evidence file before resolving this alert.")
    record = _get_record(str(alert["eoiId"]), current_user)
    known_ids = {item.get("id") for item in record.get("evidence", [])}
    if any(value not in known_ids for value in evidence_ids):
        raise HTTPException(status_code=400, detail="Resolution evidence must be uploaded to this EOI record.")
    db.eoiTrackingAlerts.update_one({"_id": alert["_id"]}, {"$set": {"status": "Resolved", "resolvedAt": _now(), "resolvedBy": str(current_user["_id"]), "resolvedByName": current_user.get("name") or "Staff", "resolutionAction": action, "resolutionEvidenceIds": evidence_ids}})
    _append_history(record["_id"], "Alert resolved", current_user, {"alertId": str(alert["_id"]), "action": action, "evidenceIds": evidence_ids})
    return {"message": "Alert resolved with action and evidence."}


@router.get("/rules")
def get_tracking_rules(current_user=Depends(get_current_user)):
    _require_access(current_user)
    active = db.eoiTrackingRules.find_one({"active": True}, sort=[("createdAt", -1)])
    history = list(db.eoiTrackingRules.find({}, {"rules": 0}).sort("createdAt", -1).limit(20))
    return {"active": _json_safe(active) if active else {"version": DEFAULT_RULES["version"], "rules": DEFAULT_RULES, "sourceUrl": DEFAULT_RULES["sourceUrls"], "effectiveFrom": DEFAULT_RULES["effectiveFrom"], "active": True}, "history": [{**_json_safe(item), "_id": str(item["_id"])} for item in history]}


@router.post("/rules")
def create_tracking_rules(payload: dict = Body(...), current_user=Depends(get_current_user)):
    _require_access(current_user)
    if current_user.get("role") not in {"CEO", "DIRECTOR"}:
        raise HTTPException(status_code=403, detail="Only CEO or Director can approve EOI rule versions.")
    version = str(payload.get("version") or "").strip()
    effective_from = _as_date(payload.get("effectiveFrom"))
    source_urls = payload.get("sourceUrls") or []
    rules = payload.get("rules")
    if not version or not effective_from or not isinstance(source_urls, list) or not source_urls or not isinstance(rules, dict):
        raise HTTPException(status_code=400, detail="Version, effective date, source URL and rule values are required.")
    if int(rules.get("minimumPoints", 0)) < 1 or int(rules.get("eoiActiveDays", 0)) < 1 or int(rules.get("invitationDeadlineDays", 0)) < 1:
        raise HTTPException(status_code=400, detail="Threshold and deadline values must be positive.")
    now = _now()
    db.eoiTrackingRules.update_many({"active": True}, {"$set": {"active": False}})
    rule_record = {"version": version, "effectiveFrom": effective_from.isoformat(), "sourceUrls": source_urls, "reviewer": str(payload.get("reviewer") or current_user.get("name") or current_user.get("email") or ""), "approvedBy": str(current_user["_id"]), "approvedByName": current_user.get("name") or current_user.get("email") or "Staff", "approvedAt": now, "active": True, "rules": {**DEFAULT_RULES, **rules, "version": version, "effectiveFrom": effective_from.isoformat(), "sourceUrls": source_urls}, "createdAt": now}
    result = db.eoiTrackingRules.insert_one(rule_record)
    rule_record["_id"] = result.inserted_id
    for record in db.eoiTracking.find(_record_query(current_user)):
        lead = db.leads.find_one({"_id": record["leadId"]})
        if lead:
            _append_history(record["_id"], "EOI rules version recalculated", current_user, {"version": version, "effectiveFrom": effective_from.isoformat()})
            _calculate_and_persist(record, lead, user=current_user)
    return _json_safe(rule_record)


@router.get("/summary")
def tracking_summary(horizon_days: int = Query(90, ge=1, le=730), current_user=Depends(get_current_user)):
    _require_access(current_user)
    _refresh_daily(current_user)
    records = list(db.eoiTracking.find(_record_query(current_user)))
    record_ids = [record["_id"] for record in records]
    open_alerts = db.eoiTrackingAlerts.count_documents({"eoiId": {"$in": record_ids}, "resolvedAt": {"$exists": False}})
    summary = {"total": len(records), "belowThreshold": 0, "mismatched": 0, "needsReview": 0, "openAlerts": open_alerts, "expiringSoon": 0, "records": []}
    today = _now().date()
    rules = _rule_set(today)
    for record in records:
        lead = db.leads.find_one({"_id": record["leadId"]})
        calc = calculate_record(record, lead, today, today + timedelta(days=horizon_days), rules) if lead else (record.get("calculation") or {})
        outcomes = calc.get("subclasses") or {}
        below = any(item.get("calculatedPoints", 0) < int(calc.get("minimumPoints", 65)) for item in outcomes.values())
        mismatch = any(item.get("mismatch") for item in outcomes.values())
        needs = any(item.get("eligibilityIssues") for item in outcomes.values())
        summary["belowThreshold"] += int(below)
        summary["mismatched"] += int(mismatch)
        summary["needsReview"] += int(needs)
        summary["records"].append({"_id": str(record["_id"]), "leadId": str(record["leadId"]), "clientName": record.get("clientName", "Unknown client"), "eoiNumber": record.get("eoiNumber", ""), "occupation": record.get("occupation", ""), "anzscoCode": record.get("anzscoCode", ""), "subclasses": record.get("subclasses", []), "pathways": record.get("pathways", {}), "status": record.get("status", "Draft"), "submissionDate": record.get("submissionDate", ""), "submittedPoints": record.get("submittedPoints", {}), "calculation": calc, "assignedTo": str(record["assignedTo"]) if record.get("assignedTo") else "", "claims": [{"category": claim.get("category"), "verificationStatus": claim.get("verificationStatus"), "validUntil": claim.get("validUntil"), "details": claim.get("details") or {}} for claim in record.get("claims", [])]})
    summary["horizonDays"] = horizon_days
    return summary


@router.post("/recalculate")
def recalculate_all(current_user=Depends(get_current_user)):
    _require_access(current_user)
    refreshed = 0
    for record in db.eoiTracking.find(_record_query(current_user)):
        lead = db.leads.find_one({"_id": record["leadId"]})
        if lead:
            _calculate_and_persist(record, lead, user=current_user)
            refreshed += 1
    _append_refresh = {"by": str(current_user["_id"]), "byName": current_user.get("name") or "Staff", "at": _now(), "records": refreshed}
    db.eoiTrackingSettings.update_one({"_id": "manualRefresh"}, {"$set": {"lastManualRefresh": _append_refresh}}, upsert=True)
    return {"refreshed": refreshed}


@router.get("/cron/daily")
def scheduled_daily_recalculation(authorization: str | None = Header(default=None)):
    secret = os.environ.get("CRON_SECRET")
    if not secret or not hmac.compare_digest(authorization or "", f"Bearer {secret}"):
        raise HTTPException(status_code=403, detail="Scheduled EOI job is not authorized.")
    refreshed = 0
    for record in db.eoiTracking.find({}):
        lead = db.leads.find_one({"_id": record["leadId"]})
        if lead:
            _calculate_and_persist(record, lead, user=None)
            refreshed += 1
    db.eoiTrackingSettings.update_one({"_id": "dailyRefresh:cron"}, {"$set": {"lastRunDate": _now().date().isoformat(), "updatedAt": _now(), "records": refreshed}}, upsert=True)
    return {"refreshed": refreshed, "date": _now().date().isoformat()}
