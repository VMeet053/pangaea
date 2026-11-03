import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from utils.db import db
from middleware.auth import get_current_user
from models.schemas import CollegeCatalogCreate

router = APIRouter(prefix="/api/colleges", tags=["colleges"])
COLLEGE_ROLES = {"CEO", "DIRECTOR", "BRANCH_ADMIN", "ADMIN"}


def _serialize_college(college):
    college["_id"] = str(college["_id"])
    if college.get("createdBy"):
        college["createdBy"] = str(college["createdBy"])
    if isinstance(college.get("createdAt"), datetime):
        college["createdAt"] = college["createdAt"].isoformat()
    return college


@router.get("")
def list_colleges(current_user=Depends(get_current_user)):
    if current_user.get("role") not in COLLEGE_ROLES:
        raise HTTPException(status_code=403, detail="You do not have access to the college catalog")
    return [_serialize_college(college) for college in db.colleges.find().sort("collegeName", 1)]


@router.post("")
def create_college(payload: CollegeCatalogCreate, current_user=Depends(get_current_user)):
    if current_user.get("role") not in COLLEGE_ROLES:
        raise HTTPException(status_code=403, detail="You do not have access to the college catalog")

    college_name = payload.collegeName.strip()
    if not college_name:
        raise HTTPException(status_code=400, detail="College name is required")

    branches = []
    seen_branches = {college_name.casefold()}
    for branch in payload.branches:
        name = branch.strip()
        if name and name.casefold() not in seen_branches:
            seen_branches.add(name.casefold())
            branches.append(name)

    available_campuses = {college_name.casefold(), *(branch.casefold() for branch in branches)}
    courses = []
    for entry in payload.courses:
        course = entry.model_dump()
        course["courseName"] = course["courseName"].strip()
        course["campus"] = course["campus"].strip()
        for field in ("tuitionFees", "materialFees", "durationMonths", "scholarshipFees"):
            course[field] = str(course.get(field) or "").strip()
        if not course["courseName"]:
            continue
        if course["campus"] and course["campus"].casefold() not in available_campuses:
            raise HTTPException(status_code=400, detail=f"Choose a campus belonging to {college_name}.")
        courses.append(course)

    if not courses:
        raise HTTPException(status_code=400, detail="Add at least one course")

    duplicate = db.colleges.find_one({
        "collegeName": {"$regex": f"^{re.escape(college_name)}$", "$options": "i"}
    })
    if duplicate:
        raise HTTPException(status_code=409, detail="This college is already in the catalog")

    college = {
        "collegeName": college_name,
        "branches": branches,
        "courses": courses,
        "createdAt": datetime.now(timezone.utc),
        "createdBy": current_user.get("_id"),
    }
    result = db.colleges.insert_one(college)
    college["_id"] = result.inserted_id
    return {"college": _serialize_college(college), "message": "College added successfully"}
