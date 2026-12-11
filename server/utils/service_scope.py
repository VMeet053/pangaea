from fastapi import HTTPException


def legacy_primary_service_index(lead):
    """Return the service that owns records created before service scoping."""
    services = [service for service in (lead or {}).get("services", []) if isinstance(service, dict)]
    if not services:
        return 0

    root_type = str((lead or {}).get("serviceType") or (lead or {}).get("preferredVisa") or "").strip().casefold()
    root_product = str((lead or {}).get("productLine") or "").strip().casefold()
    for index, service in enumerate(services):
        service_type = str(service.get("serviceType") or service.get("preferredVisa") or "").strip().casefold()
        product = str(service.get("productLine") or "").strip().casefold()
        if (not root_type or not service_type or root_type == service_type) and (not root_product or not product or root_product == product):
            return index
    return -1


def validate_service_index(lead, service_index):
    if service_index is None:
        return None
    try:
        service_index = int(service_index)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid service selection")

    services = [service for service in (lead or {}).get("services", []) if isinstance(service, dict)]
    if service_index == -1 or (not services and service_index == 0):
        return service_index
    if service_index < 0 or service_index >= len(services):
        raise HTTPException(status_code=400, detail="Selected service was not found on this lead")
    return service_index


def service_scoped_query(base_query, lead, service_index):
    """Scope records to one service, assigning old unscoped records to the legacy primary."""
    if service_index is None:
        return base_query

    index = validate_service_index(lead, service_index)
    service_query = {"serviceIndex": index}
    if index == legacy_primary_service_index(lead):
        service_query = {"$or": [service_query, {"serviceIndex": None}]}

    if not base_query:
        return service_query
    return {"$and": [base_query, service_query]}
