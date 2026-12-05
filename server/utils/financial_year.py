"""Helpers for applying a selected financial-year date range to Mongo queries."""

import re
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


_YEAR_PATTERN = re.compile(r"^(\d{4})-(\d{2})$")


def _year_start(value):
    if not value or str(value).strip().casefold() in {"all", "all-years"}:
        return None
    match = _YEAR_PATTERN.fullmatch(str(value).strip())
    if not match:
        return None
    start_year = int(match.group(1))
    if start_year < 2000 or start_year > 2100 or int(match.group(2)) != (start_year + 1) % 100:
        return None
    return start_year


def _local_timezone(country):
    country = str(country or "").strip().casefold()
    zone_name = {"australia": "Australia/Melbourne", "india": "Asia/Kolkata"}.get(country, "UTC")
    try:
        return ZoneInfo(zone_name)
    except (ZoneInfoNotFoundError, ValueError):
        return timezone.utc


def parse_financial_year(value, country=""):
    """Return UTC boundaries for a July–June year, or None for all years."""
    start_year = _year_start(value)
    if start_year is None:
        return None
    local_zone = _local_timezone(country)
    start = datetime(start_year, 7, 1, tzinfo=local_zone).astimezone(timezone.utc)
    end = datetime(start_year + 1, 7, 1, tzinfo=local_zone).astimezone(timezone.utc)
    return start, end


def financial_year_condition(current_user, field="createdAt", date_only=False):
    """Mongo condition matching datetime and ISO date-string records."""
    year = _year_start(current_user.get("financialYear"))
    if year is None:
        return None
    if date_only:
        return {field: {"$gte": f"{year}-07-01", "$lt": f"{year + 1}-07-01"}}

    bounds = parse_financial_year(current_user.get("financialYear"), current_user.get("country"))
    start, end = bounds
    start_string = start.strftime("%Y-%m-%dT%H:%M:%S")
    end_string = end.strftime("%Y-%m-%dT%H:%M:%S")
    return {"$or": [
        {field: {"$gte": start, "$lt": end}},
        {field: {"$gte": start_string, "$lt": end_string}},
        # Legacy records may store a date without a time component.
        {field: {"$gte": f"{year}-07-01", "$lt": f"{year + 1}-07-01"}},
    ]}


def apply_financial_year(query, current_user, field="createdAt", date_only=False):
    """Combine an existing Mongo query with the selected financial year."""
    condition = financial_year_condition(current_user, field, date_only=date_only)
    if not condition:
        return query
    if not query:
        return condition
    return {"$and": [query, condition]}
