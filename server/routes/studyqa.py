"""StudyQA catalogue search and indicative study-profile matching."""
import os
import re
import time
from threading import Lock

import requests
from fastapi import APIRouter, Depends, HTTPException, Request, Query
from pydantic import BaseModel, Field

from middleware.auth import get_current_user

router = APIRouter(prefix="/api/studyqa", tags=["study catalogue"])
BASE_URL = "https://studyqa.com/api/v1"
SEARCH_PARAMS = {
    "programs": {"q", "country", "region", "city", "level", "discipline", "lang", "format", "uni", "budget_min", "budget_max", "budget_currency", "duration_min", "duration_max", "deadline_from", "deadline_to", "sort"},
    "universities": {"q", "country", "region", "city", "level", "rank_max", "sort"},
    "scholarships": {"q", "country", "level", "field", "coverage", "deadline_from", "deadline_to", "sort"},
    "internships": {"q", "paid"},
    "deadlines": {"kind", "country", "region", "level", "discipline", "from", "to"},
}
DETAIL_TYPES = {"programs", "universities", "scholarships", "internships", "countries"}
_cache = {}
_cache_lock = Lock()


def _request(path, *, params=None, body=None, ttl=0):
    key = (path, tuple(sorted((params or {}).items())))
    if ttl:
        with _cache_lock:
            cached = _cache.get(key)
            if cached and cached[0] > time.monotonic():
                return cached[1]
    headers = {"Accept": "application/json"}
    if os.environ.get("STUDYQA_API_KEY"):
        headers["X-Api-Key"] = os.environ["STUDYQA_API_KEY"]
    try:
        response = requests.request("POST" if body is not None else "GET", BASE_URL + path,
                                    params=params, json=body, headers=headers, timeout=25)
    except requests.RequestException as exc:
        raise HTTPException(503, "StudyQA is temporarily unavailable. Please try again.") from exc
    try:
        result = response.json()
    except ValueError as exc:
        raise HTTPException(502, "StudyQA returned an unreadable response.") from exc
    if not response.ok:
        message = (result.get("error") or {}).get("message") if isinstance(result, dict) else None
        if response.status_code == 429:
            raise HTTPException(429, "StudyQA's request or detail limit was reached. Please try again later.",
                                headers={"Retry-After": response.headers.get("Retry-After", "60")})
        raise HTTPException(400 if response.status_code == 400 else 502, message or "StudyQA could not complete the request.")
    if ttl:
        with _cache_lock:
            if len(_cache) >= 256:
                _cache.clear()
            _cache[key] = (time.monotonic() + ttl, result)
    return result


@router.get("/filters")
def filters(current_user=Depends(get_current_user)):
    return _request("/filters", ttl=86400)


@router.get("/catalogue/{kind}")
def catalogue(kind: str, request: Request, current_user=Depends(get_current_user)):
    if kind not in SEARCH_PARAMS:
        raise HTTPException(404, "Unknown catalogue section.")
    params = {key: value for key, value in request.query_params.items()
              if key in SEARCH_PARAMS[kind] | {"page", "per_page"} and value != ""}
    return _request("/" + kind, params=params, ttl=300)


@router.get("/detail/{kind}/{item_id}")
def detail(kind: str, item_id: str, current_user=Depends(get_current_user)):
    if kind not in DETAIL_TYPES or not re.fullmatch(r"[a-zA-Z0-9_-]{1,120}", item_id):
        raise HTTPException(404, "Catalogue item not found.")
    return _request(f"/{kind}/{item_id}", ttl=3600)


class MatchRequest(BaseModel):
    profile: dict
    limit: int = Field(default=10, ge=1, le=15)


@router.post("/match")
def match(payload: MatchRequest, current_user=Depends(get_current_user)):
    return _request("/match", body=payload.model_dump())
