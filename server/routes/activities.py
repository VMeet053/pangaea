from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.encoders import jsonable_encoder
from bson import ObjectId
from datetime import datetime, timezone
from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query
from utils.financial_year import apply_financial_year
from utils.service_scope import service_scoped_query, validate_service_index
from pydantic import BaseModel

router = APIRouter(prefix="/api/activities", tags=["activities"])

class ActivityCreate(BaseModel):
    leadId: str
    type: str
    body: str
    model_config = {"extra": "allow"}

@router.post("")
def create_activity(activity: ActivityCreate, current_user = Depends(get_current_user)):
    lead_id = ObjectId(activity.leadId)
    lead = db.leads.find_one({"_id": lead_id, **get_lead_scope_query(current_user)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    act_dict = activity.model_dump()
    if act_dict.get("serviceIndex") is not None:
        act_dict["serviceIndex"] = validate_service_index(lead, act_dict["serviceIndex"])
    act_dict["leadId"] = lead_id
    act_dict["userId"] = ObjectId(current_user["_id"])
    act_dict["createdAt"] = datetime.now(timezone.utc)
    
    result = db.activities.insert_one(act_dict)
    return {"id": str(result.inserted_id)}

@router.get("/lead/{lead_id}")
def get_activities(lead_id: str, service_index: int | None = Query(None, alias="serviceIndex"), current_user = Depends(get_current_user)):
    if not ObjectId.is_valid(lead_id):
        raise HTTPException(status_code=404, detail="Lead not found")
    lead = db.leads.find_one({"_id": ObjectId(lead_id), **get_lead_scope_query(current_user)})
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    validate_service_index(lead, service_index)
    activity_query = service_scoped_query({"leadId": ObjectId(lead_id)}, lead, service_index)
    cursor = db.activities.aggregate([
        {"$match": apply_financial_year(activity_query, current_user, "createdAt")},
        {"$lookup": {
            "from": "users",
            "localField": "userId",
            "foreignField": "_id",
            "as": "user"
        }},
        {"$lookup": {
            "from": "users",
            "localField": "performedBy",
            "foreignField": "_id",
            "as": "performedByUser"
        }},
        {"$unwind": {"path": "$user", "preserveNullAndEmptyArrays": True}},
        {"$unwind": {"path": "$performedByUser", "preserveNullAndEmptyArrays": True}},
        {"$sort": {"createdAt": -1}}
    ])
    
    acts = []
    for a in cursor:
        a["_id"] = str(a["_id"])
        a["leadId"] = str(a["leadId"])
        a["userId"] = str(a["userId"]) if a.get("userId") else None
        if a.get("user"):
            a["userName"] = a["user"].get("name")
            del a["user"]
        if not a.get("userName") and a.get("performedByUser"):
            a["userName"] = a["performedByUser"].get("name")
        a.pop("performedByUser", None)
        acts.append(a)
    # Transfer audit entries also contain performedBy, sourceUserId,
    # destinationUserId and destinationBranchId. Encode all BSON IDs,
    # including any nested activity metadata, before FastAPI responds.
    return jsonable_encoder(acts, custom_encoder={ObjectId: str})
