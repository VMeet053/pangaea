from fastapi import APIRouter, Depends, HTTPException
from fastapi.encoders import jsonable_encoder
from bson import ObjectId
from datetime import datetime, timezone
from utils.db import db
from middleware.auth import get_current_user, get_lead_scope_query
from utils.financial_year import apply_financial_year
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
    if not db.leads.find_one({"_id": lead_id, **get_lead_scope_query(current_user)}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Lead not found")
    act_dict = activity.model_dump()
    act_dict["leadId"] = lead_id
    act_dict["userId"] = ObjectId(current_user["_id"])
    act_dict["createdAt"] = datetime.now(timezone.utc)
    
    result = db.activities.insert_one(act_dict)
    return {"id": str(result.inserted_id)}

@router.get("/lead/{lead_id}")
def get_activities(lead_id: str, current_user = Depends(get_current_user)):
    if not ObjectId.is_valid(lead_id) or not db.leads.find_one({"_id": ObjectId(lead_id), **get_lead_scope_query(current_user)}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Lead not found")
    cursor = db.activities.aggregate([
        {"$match": apply_financial_year({"leadId": ObjectId(lead_id)}, current_user, "createdAt")},
        {"$lookup": {
            "from": "users",
            "localField": "userId",
            "foreignField": "_id",
            "as": "user"
        }},
        {"$unwind": {"path": "$user", "preserveNullAndEmptyArrays": True}},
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
        acts.append(a)
    # Transfer audit entries also contain performedBy, sourceUserId,
    # destinationUserId and destinationBranchId. Encode all BSON IDs,
    # including any nested activity metadata, before FastAPI responds.
    return jsonable_encoder(acts, custom_encoder={ObjectId: str})
