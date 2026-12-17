"""Transfer assignment while retaining access to the same lead record."""
from datetime import datetime, timezone


def transfer_update(destination_user_id, destination_branch_id, performed_by, lead=None):
    """Build a classic update document compatible with MongoDB and DocumentDB."""
    lead = lead or {}
    shared_users = []
    for user_id in (lead.get("ownerId"), performed_by):
        if user_id is not None and user_id not in shared_users:
            shared_users.append(user_id)

    shared_branches = []
    branch_id = lead.get("branchId")
    if branch_id is not None:
        shared_branches.append(branch_id)

    update = {"$set": {
        "ownerId": destination_user_id,
        "branchId": destination_branch_id,
        "updatedAt": datetime.now(timezone.utc),
    }}
    add_to_set = {}
    for field, values in (("sharedUserIds", shared_users), ("sharedBranchIds", shared_branches)):
        if not values:
            continue
        existing = lead.get(field)
        if isinstance(existing, list):
            additions = [value for value in values if value not in existing]
            if additions:
                add_to_set[field] = {"$each": additions}
        else:
            update["$set"][field] = values
    if add_to_set:
        update["$addToSet"] = add_to_set
    return update
