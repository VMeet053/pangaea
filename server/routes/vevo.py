"""Home Affairs VEVO Visa Entitlements API proxy.

Visa holder details and entitlement responses are forwarded for a live check
and are not stored in the CRM.
"""
from __future__ import annotations

import base64
import os
import re
import tempfile
import threading
import time
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from typing import Literal

import requests
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.serialization import pkcs12
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator

from middleware.auth import get_current_user

router = APIRouter(prefix="/api/vevo", tags=["vevo"])

TOKEN_URL = "https://mtls.epsts.homeaffairs.gov.au/securityservices/sps/oauth/oauth20/token"
ENTITLEMENTS_URL = "https://api.public.homeaffairs.gov.au/visa/v1/entitlements/checks"

CATEGORY_SCOPES = {
    "IMMIGRATION_STATUS": "VSA:ENT:R VSA:ENT:G",
    "LEGAL_PRACTITIONER": "VSA:ENT:R VSA:ENT:A",
    "LICENSING_ELIGIBILITY": "VSA:ENT:R VSA:ENT:L",
    "MEDICARE_ELIGIBILITY": "VSA:ENT:R VSA:ENT:M",
    "REGISTERED_MIGRATION_AGENT": "VSA:ENT:R VSA:ENT:I",
    "RESIDENCE_STATUS": "VSA:ENT:R VSA:ENT:C",
    "STUDY_ENTITLEMENTS": "VSA:ENT:R VSA:ENT:D",
    "WORK_ENTITLEMENTS": "VSA:ENT:R VSA:ENT:E",
}

_token_cache: dict[str, tuple[str, float]] = {}
_token_lock = threading.Lock()


class VevoCheck(BaseModel):
    givenName: str | None = Field(default=None, max_length=100)
    familyName: str = Field(min_length=1, max_length=100)
    travelDocumentId: str = Field(min_length=1, max_length=14)
    travelDocumentIssuingCountry: str = Field(pattern=r"^[A-Z]{3}$")
    birthDate: date
    entitlementCategory: Literal[
        "IMMIGRATION_STATUS",
        "LEGAL_PRACTITIONER",
        "LICENSING_ELIGIBILITY",
        "MEDICARE_ELIGIBILITY",
        "REGISTERED_MIGRATION_AGENT",
        "RESIDENCE_STATUS",
        "STUDY_ENTITLEMENTS",
        "WORK_ENTITLEMENTS",
    ]
    holderConsent: bool

    @field_validator("givenName", "familyName", "travelDocumentId", mode="before")
    @classmethod
    def trim_text_fields(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("travelDocumentIssuingCountry", mode="before")
    @classmethod
    def normalize_issuing_country(cls, value):
        return value.strip().upper() if isinstance(value, str) else value

    @field_validator("birthDate")
    @classmethod
    def reject_future_birth_dates(cls, value):
        if value > date.today():
            raise ValueError("Date of birth cannot be in the future.")
        return value


def _enabled_categories() -> list[str]:
    configured = os.environ.get("VEVO_ENTITLEMENT_CATEGORIES", "").strip()
    if not configured:
        return list(CATEGORY_SCOPES)
    values = [part.strip().upper() for part in configured.split(",") if part.strip()]
    if any(value not in CATEGORY_SCOPES for value in values):
        return []
    return list(dict.fromkeys(values))


def _certificate_source_configured() -> bool:
    pfx_base64 = os.environ.get("VEVO_PFX_BASE64", "").strip()
    pfx_path = os.environ.get("VEVO_PFX_PATH", "").strip()
    return bool(pfx_base64 or (pfx_path and os.path.isfile(pfx_path)))


def _is_configured() -> bool:
    return bool(os.environ.get("VEVO_CLIENT_ID", "").strip() and _certificate_source_configured())


@contextmanager
def _client_certificate_files():
    """Materialize a PFX certificate to short-lived, private PEM files."""
    pfx_base64 = os.environ.get("VEVO_PFX_BASE64", "").strip()
    pfx_path = os.environ.get("VEVO_PFX_PATH", "").strip()
    try:
        pfx_data = base64.b64decode(pfx_base64, validate=True) if pfx_base64 else Path(pfx_path).read_bytes()
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=503, detail="VEVO certificate configuration is invalid.") from exc

    password_value = os.environ.get("VEVO_PFX_PASSWORD")
    password = password_value.encode("utf-8") if password_value else None
    try:
        private_key, certificate, additional_certificates = pkcs12.load_key_and_certificates(pfx_data, password)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="VEVO certificate could not be opened. Check its password and file.") from exc
    if private_key is None or certificate is None:
        raise HTTPException(status_code=503, detail="VEVO certificate must contain a client certificate and private key.")

    cert_pem = certificate.public_bytes(serialization.Encoding.PEM)
    for chain_certificate in additional_certificates or []:
        cert_pem += chain_certificate.public_bytes(serialization.Encoding.PEM)
    key_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )

    with tempfile.TemporaryDirectory(prefix="vevo-mtls-") as temp_dir:
        cert_file = os.path.join(temp_dir, "client-cert.pem")
        key_file = os.path.join(temp_dir, "client-key.pem")
        with open(cert_file, "wb") as cert_stream:
            cert_stream.write(cert_pem)
        with open(key_file, "wb") as key_stream:
            key_stream.write(key_pem)
        try:
            os.chmod(key_file, 0o600)
        except OSError:
            pass
        yield cert_file, key_file


def _get_access_token(client_id: str, scope: str) -> str:
    cache_key = f"{client_id}:{scope}"
    now = time.monotonic()
    cached = _token_cache.get(cache_key)
    if cached and cached[1] > now + 60:
        return cached[0]

    with _token_lock:
        now = time.monotonic()
        cached = _token_cache.get(cache_key)
        if cached and cached[1] > now + 60:
            return cached[0]
        try:
            with _client_certificate_files() as certificate:
                response = requests.post(
                    TOKEN_URL,
                    data={"grant_type": "client_credentials", "client_id": client_id, "scope": scope},
                    headers={"Accept": "application/json"},
                    cert=certificate,
                    timeout=(5, 20),
                )
        except requests.RequestException as exc:
            raise HTTPException(status_code=502, detail="Could not connect to the Home Affairs authentication service.") from exc
        if response.status_code != 200:
            raise HTTPException(
                status_code=502,
                detail="Home Affairs authentication failed. Check the VEVO client ID, certificate, and authorised scopes.",
            )
        try:
            token_data = response.json()
            token = token_data["access_token"]
            expires_in = int(token_data.get("expires_in", 28799))
        except (ValueError, TypeError, KeyError):
            raise HTTPException(status_code=502, detail="Home Affairs returned an invalid authentication response.")
        if not isinstance(token, str) or not token:
            raise HTTPException(status_code=502, detail="Home Affairs returned an invalid authentication response.")
        _token_cache[cache_key] = (token, time.monotonic() + max(60, expires_in - 90))
        return token


def _upstream_error_code(response: requests.Response) -> str | None:
    try:
        errors = response.json().get("errors", [])
        code = errors[0].get("code") if errors else None
        if isinstance(code, str) and re.fullmatch(r"[A-Z0-9_-]{1,40}", code):
            return code
    except (ValueError, AttributeError, TypeError):
        pass
    return None


@router.get("/status")
def vevo_status(current_user=Depends(get_current_user)):
    return {
        "configured": _is_configured(),
        "categories": _enabled_categories(),
    }


@router.post("/check")
def check_visa_entitlements(
    payload: VevoCheck,
    response: Response,
    current_user=Depends(get_current_user),
):
    response.headers["Cache-Control"] = "no-store, max-age=0"
    if not payload.holderConsent:
        raise HTTPException(status_code=400, detail="Confirm that the visa holder has given permission before continuing.")
    if not _is_configured():
        raise HTTPException(status_code=503, detail="VEVO is not connected yet. Configure the Home Affairs client ID and machine certificate on the server.")
    if payload.entitlementCategory not in _enabled_categories():
        raise HTTPException(status_code=403, detail="This entitlement category is not enabled for the VEVO integration.")

    client_id = os.environ["VEVO_CLIENT_ID"].strip()
    scope = CATEGORY_SCOPES[payload.entitlementCategory]
    request_id = os.urandom(16).hex()
    span_id = os.urandom(8).hex()
    body = {
        "data": {
            "familyName": payload.familyName,
            "travelDocumentId": payload.travelDocumentId,
            "travelDocumentIssuingCountry": payload.travelDocumentIssuingCountry,
            "birthDate": payload.birthDate.isoformat(),
            "entitlementCategory": payload.entitlementCategory,
        }
    }
    if payload.givenName:
        body["data"]["givenName"] = payload.givenName

    access_token = _get_access_token(client_id, scope)

    try:
        upstream = requests.post(
            ENTITLEMENTS_URL,
            json=body,
            headers={
                "Authorization": f"Bearer {access_token}",
                "x-api-key": client_id,
                "traceparent": f"00-{request_id}-{span_id}-01",
                "tracestate": "pangaea=vevo",
                "Accept": "application/json",
            },
            timeout=(5, 20),
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail="The Home Affairs VEVO service could not be reached.") from exc

    if upstream.status_code == 429:
        raise HTTPException(status_code=429, detail="The Home Affairs VEVO rate limit has been reached. Wait before trying again.")
    if upstream.status_code == 400:
        raise HTTPException(status_code=422, detail="VEVO rejected the supplied details. Check the name, date of birth, passport number, and issuing country.")
    if upstream.status_code == 403:
        raise HTTPException(status_code=403, detail="The Home Affairs client is not authorised for this entitlement category.")
    if upstream.status_code in (401, 500) or upstream.status_code >= 500:
        raise HTTPException(status_code=502, detail="Home Affairs could not complete the VEVO check. Check the integration credentials or retry later.")
    if upstream.status_code != 200:
        error_code = _upstream_error_code(upstream)
        message = "Home Affairs could not complete the VEVO check."
        if error_code:
            message = f"{message} Reference: {error_code}."
        raise HTTPException(status_code=502, detail=message)

    try:
        result = upstream.json()
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="Home Affairs returned an unreadable VEVO response.") from exc
    data = result.get("data") if isinstance(result, dict) else None
    if not isinstance(data, dict):
        raise HTTPException(status_code=502, detail="Home Affairs returned an incomplete VEVO response.")
    remaining = upstream.headers.get("RateLimit-Remaining")
    return {
        "data": data,
        "rateLimitRemaining": remaining,
    }
