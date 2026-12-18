import re
from datetime import date, datetime, timezone
from typing import Literal
from pydantic import BaseModel, Field

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from utils.db import db
from middleware.auth import get_current_user
from models.schemas import CollegeCatalogCreate

router = APIRouter(prefix="/api/colleges", tags=["colleges"])
eligibility_router = APIRouter(prefix="/api/eligibility-check", tags=["eligibility check"])
COLLEGE_ROLES = {"CEO", "DIRECTOR", "BRANCH_ADMIN", "ADMIN"}


class EligibilityProfile(BaseModel):
    country: Literal["Australia"] = "Australia"
    city: str = Field(default="", max_length=100)
    age: int = Field(ge=18, le=100)
    education: Literal["none", "trade", "bachelor", "doctorate"]
    ieltsListening: float | None = Field(default=None, ge=0, le=9)
    ieltsReading: float | None = Field(default=None, ge=0, le=9)
    ieltsWriting: float | None = Field(default=None, ge=0, le=9)
    ieltsSpeaking: float | None = Field(default=None, ge=0, le=9)
    overseasYears: float = Field(default=0, ge=0, le=50)
    australianYears: float = Field(default=0, ge=0, le=50)


@eligibility_router.post("/screen")
def screen_eligibility(profile: EligibilityProfile, current_user=Depends(get_current_user)):
    """Indicative Australian skilled migration score based on self-reported inputs."""
    from routes.eoi_tracking import _age_points, _rule_set
    rules = _rule_set(date.today())
    scores = [profile.ieltsListening, profile.ieltsReading, profile.ieltsWriting, profile.ieltsSpeaking]
    minimum_ielts = min(scores) if all(score is not None for score in scores) else None
    english = "Superior" if minimum_ielts is not None and minimum_ielts >= 8 else "Proficient" if minimum_ielts is not None and minimum_ielts >= 7 else "Competent" if minimum_ielts is not None and minimum_ielts >= 6 else "Review required"
    employment = rules["employmentPoints"]
    def employment_points(years, category):
        bands = employment[category]
        return int(bands.get("8+" if years >= 8 else "5-8" if years >= 5 else "3-5" if years >= 3 else "1-3" if years >= 1 else "", 0))
    overseas = employment_points(profile.overseasYears, "overseas")
    australian = employment_points(profile.australianYears, "australian")
    education_key = {"trade": "eligibleTradeOrDiploma", "bachelor": "recognisedBachelorOrHigher", "doctorate": "recognisedDoctorate"}.get(profile.education)
    categories = {
        "Age": _age_points(profile.age, rules),
        "Education": int(rules["educationPoints"].get(education_key, 0)),
        "English": int(rules["englishPoints"].get(english, 0)),
        "Overseas employment": overseas,
        "Australian employment": australian,
        "Employment cap adjustment": min(0, int(employment.get("combinedCap", 20)) - overseas - australian),
    }
    base = sum(categories.values())
    threshold = int(rules.get("minimumPoints", 65))
    pathways = []
    for subclass, label in (("189", "Skilled Independent"), ("190", "Skilled Nominated"), ("491", "Skilled Work Regional")):
        nomination = int(rules["nominationPoints"].get(subclass, 0))
        total = base + nomination
        status = "Age requirement not met" if profile.age >= 45 else "English review required" if english == "Review required" else "Indicative threshold met" if total >= threshold else "Below indicative threshold"
        pathways.append({"subclass": subclass, "name": label, "conditionalNominationPoints": nomination, "totalPoints": total, "status": status})
    return {"country": "Australia", "rulesVersion": rules.get("version"), "minimumPoints": threshold,
            "englishLevel": english, "categories": categories, "basePoints": base, "pathways": pathways}


@eligibility_router.get("/courses")
def eligibility_courses(current_user=Depends(get_current_user)):
    """Read the saved course offerings for eligibility screening and search."""
    offerings = []
    for college in db.colleges.find({}, {"collegeName": 1, "city": 1, "country": 1, "courses": 1}).sort("collegeName", 1):
        for index, course in enumerate(college.get("courses") or []):
            if not isinstance(course, dict) or not course.get("courseName"):
                continue
            offerings.append({
                "id": f"{college['_id']}:{index}",
                "collegeName": college.get("collegeName") or "",
                "courseName": course["courseName"],
                "campus": course.get("campus") or "",
                "city": course.get("city") or college.get("city") or "",
                "country": course.get("country") or college.get("country") or "",
                "currency": course.get("currency") or "",
                "tuitionFees": course.get("tuitionFees") or "",
                "materialFees": course.get("materialFees") or "",
                "scholarshipFees": course.get("scholarshipFees") or "",
                "durationMonths": course.get("durationMonths") or "",
                "minimumIelts": course.get("minimumIelts"),
                "minimumMarks": course.get("minimumMarks"),
            })
    return offerings


def _serialize_college(college):
    college["_id"] = str(college["_id"])
    if college.get("createdBy"):
        college["createdBy"] = str(college["createdBy"])
    if isinstance(college.get("createdAt"), datetime):
        college["createdAt"] = college["createdAt"].isoformat()
    if isinstance(college.get("updatedAt"), datetime):
        college["updatedAt"] = college["updatedAt"].isoformat()
    return college


@router.get("")
def list_colleges(current_user=Depends(get_current_user)):
    _require_catalog_access(current_user)
    return [_serialize_college(college) for college in db.colleges.find().sort("collegeName", 1)]


def _require_catalog_access(current_user):
    if current_user.get("role") not in COLLEGE_ROLES:
        raise HTTPException(status_code=403, detail="You do not have access to the college catalog")


def _prepare_college(payload):
    college_name = payload.collegeName.strip()
    if not college_name:
        raise HTTPException(status_code=400, detail="College name is required")

    college_city = str(payload.city or "").strip()
    college_country = str(payload.country or "").strip()
    branches = []
    seen_branches = {college_name.casefold()}
    for branch in payload.branches:
        if isinstance(branch, dict):
            name = str(branch.get("campus") or branch.get("name") or "").strip()
            city = str(branch.get("city") or "").strip()
        else:
            name = str(branch or "").strip()
            city = ""
        if name and name.casefold() not in seen_branches:
            seen_branches.add(name.casefold())
            branches.append({"campus": name, "city": city})

    available_campuses = {branch["campus"].casefold() for branch in branches}
    courses = []
    for entry in payload.courses:
        course = entry.model_dump()
        course["courseName"] = course["courseName"].strip()
        course["campus"] = course["campus"].strip()
        course["city"] = course.get("city", "").strip()
        course["country"] = course.get("country", "").strip()
        course["currency"] = str(course.get("currency") or "AUD").strip().upper()
        if course["currency"] not in {"AUD", "INR", "USD", "CAD", "GBP", "EUR"}:
            raise HTTPException(status_code=400, detail="Choose a supported course fee currency.")
        for field in ("tuitionFees", "materialFees", "durationMonths", "scholarshipFees"):
            course[field] = str(course.get(field) or "").strip()
        if not course["courseName"]:
            continue
        if course["campus"].casefold() not in available_campuses:
            raise HTTPException(status_code=400, detail=f"Choose a campus belonging to {college_name}.")
        courses.append(course)

    if not courses:
        raise HTTPException(status_code=400, detail="Add at least one course")

    return {"collegeName": college_name, "city": college_city, "country": college_country, "branches": branches, "courses": courses}


def _duplicate_college_query(college_name, exclude_id=None):
    query = {"collegeName": {"$regex": f"^{re.escape(college_name)}$", "$options": "i"}}
    if exclude_id is not None:
        query["_id"] = {"$ne": exclude_id}
    return query


@router.post("")
def create_college(payload: CollegeCatalogCreate, current_user=Depends(get_current_user)):
    _require_catalog_access(current_user)
    college_data = _prepare_college(payload)
    if db.colleges.find_one(_duplicate_college_query(college_data["collegeName"])):
        raise HTTPException(status_code=409, detail="This college is already in the catalog")

    college = {
        **college_data,
        "createdAt": datetime.now(timezone.utc),
        "createdBy": current_user.get("_id"),
    }
    result = db.colleges.insert_one(college)
    college["_id"] = result.inserted_id
    return {"college": _serialize_college(college), "message": "College added successfully"}


@router.put("/{college_id}")
def update_college(college_id: str, payload: CollegeCatalogCreate, current_user=Depends(get_current_user)):
    _require_catalog_access(current_user)
    if not ObjectId.is_valid(college_id):
        raise HTTPException(status_code=400, detail="Invalid college ID")

    college_oid = ObjectId(college_id)
    if not db.colleges.find_one({"_id": college_oid}):
        raise HTTPException(status_code=404, detail="College not found")

    college_data = _prepare_college(payload)
    if db.colleges.find_one(_duplicate_college_query(college_data["collegeName"], exclude_id=college_oid)):
        raise HTTPException(status_code=409, detail="This college is already in the catalog")

    db.colleges.update_one({"_id": college_oid}, {"$set": {**college_data, "updatedAt": datetime.now(timezone.utc)}})
    college = db.colleges.find_one({"_id": college_oid})
    return {"college": _serialize_college(college), "message": "College updated successfully"}


@router.delete("/{college_id}")
def delete_college(college_id: str, current_user=Depends(get_current_user)):
    _require_catalog_access(current_user)
    if not ObjectId.is_valid(college_id):
        raise HTTPException(status_code=400, detail="Invalid college ID")

    result = db.colleges.delete_one({"_id": ObjectId(college_id)})
    if not result.deleted_count:
        raise HTTPException(status_code=404, detail="College not found")
    return {"message": "College deleted successfully"}
