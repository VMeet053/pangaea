import os
import time
from pathlib import Path
from dotenv import load_dotenv
from pymongo import MongoClient
from pymongo.errors import PyMongoError, ServerSelectionTimeoutError, OperationFailure
from urllib.parse import quote_plus, unquote

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

DATABASE_URL = os.environ.get("DATABASE_URL")
LOCAL_DATABASE_URL = os.environ.get(
    "LOCAL_DATABASE_URL",
    "mongodb://localhost:27017/"
)

_IS_VERCEL_OR_PROD = bool(os.environ.get("VERCEL") or os.environ.get("ENV") == "production")


def _normalize_mongodb_uri(uri: str) -> str:
    """Fix a MongoDB URI by ensuring username and password are properly URL-encoded."""
    if not isinstance(uri, str) or "://" not in uri:
        return uri

    try:
        prefix, remainder = uri.split("://", 1)
    except ValueError:
        return uri

    if prefix not in ("mongodb", "mongodb+srv"):
        return uri

    slash_idx = remainder.find("/")
    if slash_idx >= 0:
        authority = remainder[:slash_idx]
        rest = remainder[slash_idx:]
    else:
        authority = remainder
        rest = ""

    if "@" not in authority:
        return uri

    at_idx = authority.rfind("@")
    credentials = authority[:at_idx]
    host = authority[at_idx + 1:]

    if not credentials or ":" not in credentials:
        return uri

    raw_user, raw_pass = credentials.split(":", 1)

    decoded_user = unquote(raw_user)
    decoded_pass = unquote(raw_pass)

    encoded_user = quote_plus(decoded_user)
    encoded_pass = quote_plus(decoded_pass)

    if encoded_user == raw_user and encoded_pass == raw_pass:
        return uri

    new_authority = f"{encoded_user}:{encoded_pass}@{host}"
    new_uri = f"{prefix}://{new_authority}{rest}"
    print(f"[DB] DATABASE_URL credentials normalized (fixed password with special chars).")
    return new_uri


DATABASE_URL = _normalize_mongodb_uri(DATABASE_URL) if DATABASE_URL else DATABASE_URL
LOCAL_DATABASE_URL = _normalize_mongodb_uri(LOCAL_DATABASE_URL)

# ─────────────────────────────────────────────────────────────────────────────
# Lazy client + db.  No network I/O at import time!
#
# On Vercel serverless we MUST NOT block the cold-start import with DB pings.
# pymongo's MongoClient is already lazy: first real command triggers connect.
# We still construct BOTH clients here so swapping is cheap, but real health
# checks happen only when verify_db_connection() or the first .find_one() runs.
# ─────────────────────────────────────────────────────────────────────────────

_atlas_client = None
_local_client = None

if DATABASE_URL:
    try:
        _atlas_client = MongoClient(DATABASE_URL, serverSelectionTimeoutMS=10000, connectTimeoutMS=10000)
    except Exception as err:
        print(f"[DB] WARN Could not create Atlas MongoClient: {type(err).__name__}: {err}")

if not _IS_VERCEL_OR_PROD:
    try:
        _local_client = MongoClient(LOCAL_DATABASE_URL, serverSelectionTimeoutMS=5000, connectTimeoutMS=5000)
    except Exception as err:
        print(f"[DB] WARN Could not create local MongoClient: {type(err).__name__}: {err}")
else:
    print("[DB] Vercel/production detected — skipping local fallback client creation (no localhost MongoDB in serverless).")

client = _atlas_client or _local_client
if client is None:
    raise RuntimeError("Neither Atlas DATABASE_URL nor LOCAL_DATABASE_URL produced a MongoClient.")

db = client["pangaea_crm"]
ACTIVE_DB_LABEL: str = "UNKNOWN"  # ATLAS | LOCAL | BROKEN — set on first real verify()
_LAST_VERIFY_TS = 0.0
_LAST_VERIFY_OK = False
_LAST_ERRORS = []


def _verify_and_switch(timeout_ms: int = 4000) -> bool:
    """Try Atlas first, then local fallback.  Update ACTIVE_DB_LABEL.

    Only actually issues a ping if the cached check is older than 30s or was
    failing last time — keeps the hot path fast.
    """
    global ACTIVE_DB_LABEL, _LAST_VERIFY_TS, _LAST_VERIFY_OK, _LAST_ERRORS
    global client, db
    now = time.time()

    # Fresh cache hit (last 30s, was OK) -> reuse label
    if _LAST_VERIFY_OK and (now - _LAST_VERIFY_TS) < 30:
        return True

    errors_this_round = []

    # 1) Atlas
    if _atlas_client is not None:
        try:
            _db = _atlas_client["pangaea_crm"]
            ping_start = time.time()
            result = _db.command("ping")
            took_ms = int((time.time() - ping_start) * 1000)
            client = _atlas_client
            db = _db
            ACTIVE_DB_LABEL = "ATLAS"
            _LAST_VERIFY_TS = now
            _LAST_VERIFY_OK = True
            _LAST_ERRORS = []
            if took_ms > 200:
                print(f"[DB] OK Atlas verified ({took_ms}ms): {result}")
            return True
        except (ServerSelectionTimeoutError, OperationFailure, PyMongoError) as err:
            msg = f"Atlas: {type(err).__name__}: {err}"
            errors_this_round.append(msg)
            print(f"[DB] WARN {msg}")

    # 2) Local fallback (skipped in prod/Vercel entirely)
    if _local_client is not None and not _IS_VERCEL_OR_PROD:
        try:
            _db = _local_client["pangaea_crm"]
            result = _db.command("ping")
            client = _local_client
            db = _db
            ACTIVE_DB_LABEL = "LOCAL"
            _LAST_VERIFY_TS = now
            _LAST_VERIFY_OK = True
            _LAST_ERRORS = errors_this_round
            print(f"[DB] OK Local fallback verified: {result}")
            return True
        except (ServerSelectionTimeoutError, OperationFailure, PyMongoError) as err:
            msg = f"Local: {type(err).__name__}: {err}"
            errors_this_round.append(msg)
            print(f"[DB] WARN {msg}")

    ACTIVE_DB_LABEL = "BROKEN"
    _LAST_VERIFY_TS = now
    _LAST_VERIFY_OK = False
    _LAST_ERRORS = errors_this_round
    return False


def verify_db_connection() -> dict:
    """Verify MongoDB connectivity.  Triggers Atlas/fallback switch if needed.

    Returns the ping response from the active DB, or raises the last error if
    both connections are broken.
    """
    ok = _verify_and_switch()
    if not ok:
        # Re-raise the actual last-encountered error so FastAPI exception handlers work
        if _LAST_ERRORS:
            last_msg = _LAST_ERRORS[-1]
            if "Atlas:" in last_msg and "OperationFailure" in last_msg:
                raise OperationFailure(last_msg, code=8000)
            if "ServerSelectionTimeoutError" in last_msg:
                raise ServerSelectionTimeoutError(last_msg)
        raise PyMongoError("No MongoDB connection available. " + " | ".join(_LAST_ERRORS))
    return db.command("ping")


def get_active_db_label() -> str:
    """Return 'ATLAS', 'LOCAL', 'BROKEN', or 'UNKNOWN'."""
    if ACTIVE_DB_LABEL == "UNKNOWN":
        # Cheap non-blocking probe — will update label on success
        try:
            _verify_and_switch(timeout_ms=2000)
        except Exception:
            pass
    return ACTIVE_DB_LABEL


def get_last_connect_errors():
    return list(_LAST_ERRORS)
