"""Transfer assignment while retaining access to the same lead record."""
from datetime import datetime, timezone


def transfer_update(destination_user_id, destination_branch_id, performed_by):
    return [{"$set": {
        "sharedUserIds": {"$setUnion": [
            {"$ifNull": ["$sharedUserIds", []]},
            {"$filter": {"input": ["$ownerId", performed_by],
                         "as": "id", "cond": {"$ne": ["$$id", None]}}},
        ]},
        "sharedBranchIds": {"$setUnion": [
            {"$ifNull": ["$sharedBranchIds", []]},
            {"$cond": [{"$ne": [{"$ifNull": ["$branchId", None]}, None]},
                       ["$branchId"], []]},
        ]},
        "ownerId": destination_user_id,
        "branchId": destination_branch_id,
        "updatedAt": datetime.now(timezone.utc),
    }}]
