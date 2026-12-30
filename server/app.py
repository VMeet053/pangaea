from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pymongo.errors import PyMongoError, ServerSelectionTimeoutError, OperationFailure
from dotenv import load_dotenv
import os
import asyncio
from pathlib import Path
from http.cookies import SimpleCookie
from datetime import datetime, timezone
from bson import ObjectId

# Resolve local configuration independently of the launch directory. Deployed
# environment variables remain authoritative (dotenv does not override them).
load_dotenv(Path(__file__).resolve().parent / ".env", override=False)

from utils.db import db
from utils.auth_utils import decode_access_token
from utils.auth_utils import hash_password
from utils.lead_codes import format_lead_code
from utils.rate_limiter import limiter  # noqa: F401 - exported for routes to import
from utils.attendance_utils import auto_clock_out_all_open_attendance

from routes.auth import router as auth_router
from routes.users import router as users_router
from routes.leads import router as leads_router
from routes.branches import router as branches_router
from routes.cases import router as cases_router
from routes.activities import router as activities_router
from routes.documents import router as documents_router
from routes.finance import router as finance_router
from routes.vevo import router as vevo_router
from routes.hr import router as hr_router
from routes.tasks import router as tasks_router
from routes.agreements import router as agreements_router
from routes.digio import router as digio_router
from routes.dashboard import router as dashboard_router
from routes.immigration import router as immigration_router
from routes.appointments import router as appointments_router
from routes.trash import router as trash_router
from routes.audit_logs import router as audit_logs_router
from routes.eoi import router as eoi_router
from routes.eoi_tracking import router as eoi_tracking_router
from routes.colleges import router as colleges_router, eligibility_router
from routes.studyqa import router as studyqa_router
from routes.announcements import router as announcements_router
from routes.access_control import router as access_control_router
from routes.lead_forms import router as lead_forms_router
from routes.imp_form_signing import router as imp_form_signing_router
from routes.client_leads import router as client_leads_router
from routes.desktop_screen_captures import router as desktop_screen_captures_router
from routes.chat import router as chat_router
from routes.executives import router as executives_router

_IS_PRODUCTION = os.environ.get("ENV", "development") == "production"

app = FastAPI(
    title="Pangaea Pathways CRM API",
    docs_url="/docs" if not _IS_PRODUCTION else None,
    redoc_url="/redoc" if not _IS_PRODUCTION else None,
)

allowed_origins_env = os.environ.get("ALLOWED_ORIGINS")
default_origins = [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173",
    "https://pangaea-woad.vercel.app",
]

if allowed_origins_env:
    env_origins = [origin.strip() for origin in allowed_origins_env.split(",") if origin.strip() and origin.strip() != "*"]
    origins = list(set(default_origins + env_origins))
else:
    origins = default_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=r"https://.*\.vercel\.app|http://(localhost|127\.0\.0\.1):\d+",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Requested-With", "Cookie", "X-Active-Branch", "X-Financial-Year"],
)
app.add_middleware(GZipMiddleware, minimum_size=1000)

@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response: Response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    return response

@app.exception_handler(ServerSelectionTimeoutError)
async def mongo_timeout_exception_handler(request: Request, exc: ServerSelectionTimeoutError):
    return JSONResponse(
        status_code=503,
        content={"detail": "Database Connection Failed: Unable to reach MongoDB. Please check DATABASE_URL in Vercel settings or start local ."}
    )

@app.exception_handler(OperationFailure)
async def mongo_operation_exception_handler(request: Request, exc: OperationFailure):
    if exc.code == 18 or getattr(exc, "code_name", None) == "AuthenticationFailed":
        detail = "MongoDB authentication failed. Please ask an administrator to check the database credentials."
    else:
        detail = "Database operation failed. Please retry. If the problem continues, contact an administrator."
    print(f"[MongoDB operation failure] code={exc.code} name={getattr(exc, 'code_name', None)}")
    return JSONResponse(
        status_code=500,
        content={"detail": detail}
    )

@app.exception_handler(PyMongoError)
async def mongo_generic_exception_handler(request: Request, exc: PyMongoError):
    return JSONResponse(
        status_code=503,
        content={"detail": f"Database Error: {type(exc).__name__}: {str(exc)}"}
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    import traceback
    tb = traceback.format_exc()
    print("!!! [UNHANDLED EXCEPTION] !!!")
    print(tb)
    return JSONResponse(
        status_code=500,
        content={
            "detail": f"Internal Server Error: {type(exc).__name__}: {str(exc)}"
        }
    )

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(leads_router)
app.include_router(branches_router)
app.include_router(cases_router)
app.include_router(activities_router)
app.include_router(documents_router)
app.include_router(finance_router)
app.include_router(vevo_router)
app.include_router(hr_router)
app.include_router(tasks_router)
app.include_router(agreements_router)
app.include_router(digio_router)
app.include_router(dashboard_router)
app.include_router(immigration_router)
app.include_router(appointments_router)
app.include_router(trash_router)
app.include_router(audit_logs_router)
app.include_router(eoi_router)
app.include_router(eoi_tracking_router)
app.include_router(colleges_router)
app.include_router(eligibility_router)
app.include_router(studyqa_router)
app.include_router(announcements_router)
app.include_router(access_control_router)
app.include_router(lead_forms_router)
app.include_router(imp_form_signing_router)
app.include_router(client_leads_router)
app.include_router(desktop_screen_captures_router)
app.include_router(chat_router)
app.include_router(executives_router)


@app.middleware("http")
async def record_successful_user_actions(request: Request, call_next):
    """Keep an audit trail of successful API writes without storing request data."""
    response = await call_next(request)
    path = request.url.path
    method = request.method.upper()
    if (not path.startswith("/api/") or response.status_code >= 400
            or method not in {"POST", "PUT", "PATCH", "DELETE"}
            or path.startswith("/api/audit-logs")):
        return response

    token = request.cookies.get("pangaea_session")
    if not token:
        # Successful login and MFA endpoints set the authenticated cookie in their response.
        try:
            cookies = SimpleCookie()
            for header_name, header_value in response.raw_headers:
                if header_name.lower() == b"set-cookie":
                    cookies.load(header_value.decode("latin-1"))
            token = cookies.get("pangaea_session").value if cookies.get("pangaea_session") else None
        except Exception:
            token = None

    try:
        payload = decode_access_token(token) if token else None
        user_id = payload.get("sub") if payload else None
        user = db.users.find_one({"_id": ObjectId(user_id)}, {"name": 1, "role": 1}) if ObjectId.is_valid(user_id or "") else None
        if user:
            if path == "/api/auth/login" or path == "/api/auth/google/login":
                action = "Signed in"
            elif path == "/api/auth/logout":
                action = "Signed out"
            elif method == "POST":
                action = "Created or submitted"
            elif method in {"PUT", "PATCH"}:
                action = "Updated"
            else:
                action = "Deleted"
            db.audit_logs.insert_one({
                "userId": user["_id"],
                "userName": user.get("name", "Unknown user"),
                "role": user.get("role", "Unknown"),
                "action": action,
                "resource": path,
                "method": method,
                "statusCode": response.status_code,
                "source": "api",
                "createdAt": datetime.now(timezone.utc),
            })
    except Exception as exc:
        # Audit failure must not turn a successful user action into an API failure.
        print(f"[AUDIT] Could not record API activity: {type(exc).__name__}")
    return response


@app.on_event("startup")
async def start_daily_attendance_clock_out():
    """Keep the 6 PM automatic clock-out active while the API is running.
    Disabled on Vercel (serverless) because persistent background tasks are not supported.
    """
    if os.environ.get("VERCEL"):
        # Vercel serverless does not support persistent background tasks
        print("[ATTENDANCE] Skipping background clock-out loop (serverless environment).")
        return

    async def attendance_clock_out_loop():
        while True:
            try:
                closed_count = await asyncio.to_thread(auto_clock_out_all_open_attendance)
                if closed_count:
                    print(f"[ATTENDANCE] Auto clocked out {closed_count} user(s) at 6 PM.")
            except Exception as exc:
                print(f"[ATTENDANCE] Scheduled clock-out check failed: {exc}")
            await asyncio.sleep(60)

    asyncio.create_task(attendance_clock_out_loop())


@app.on_event("startup")
def verify_and_seed_database():
    """Verify DB connectivity first, then seed branches and the initial CEO account."""
    # Existing production databases must serve requests before maintenance work.
    # Bootstrap/migrations can be explicitly enabled for a new deployment.
    if (os.environ.get("VERCEL") or os.environ.get("ENV") == "production") and os.environ.get("RUN_STARTUP_MAINTENANCE") != "1":
        return
    try:
        ping = db.command("ping")
        print(f"[STARTUP] MongoDB connection OK. Ping: {ping}")
    except Exception as err:
        print(f"[STARTUP ERROR] MongoDB connection FAILED: {type(err).__name__}: {err}")
        print("[STARTUP ERROR] Login endpoints will return DB-specific errors until this is fixed.")
    try:
        _do_seed_database()
    except Exception as err:
        print(f"[STARTUP ERROR] Database seeding exception caught safely: {err}")

def _do_seed_database():
    # ─── Seed Branches ───────────────────────────────────────────────────────
    branches = [
        {"name": "Australia HQ", "city": "Sydney",     "country": "Australia"},
        {"name": "Melbourne",    "city": "Melbourne",   "country": "Australia"},
        {"name": "Surat",        "city": "Surat",       "country": "India"},
        {"name": "Ahmedabad",    "city": "Ahmedabad",   "country": "India"},
    ]
    # Bootstrap only a new database; never recreate branches removed by the CEO.
    if not db.branches.find_one({}) and not db.users.find_one({}):
        for branch in branches:
            db.branches.insert_one(branch)

    # ─── Seed / Reset CEO Account ────────────────────────────────────────────
    from datetime import datetime, timezone
    ceo_email = os.environ.get("CEO_EMAIL", "ceo@pangaeapathways.com")
    ceo_password = os.environ.get("CEO_PASSWORD", "Admin@123")

    ceo_doc = db.users.find_one({"role": "CEO"})
    ceo_hash = hash_password(ceo_password)
    ceo_payload = {
        "email": ceo_email,
        "name": "Pangaea CEO",
        "passwordHash": ceo_hash,
        "googleId": None,
        "role": "CEO",
        "country": None,
        "branchId": None,
        "createdBy": None,
        "isActive": True,
        "emailVerifiedAt": datetime.now(timezone.utc),
        "totpEnabled": False,
        "totpSecret": None,
        "updatedAt": datetime.now(timezone.utc),
    }
    if not ceo_doc:
        ceo_payload["createdAt"] = datetime.now(timezone.utc)
        db.users.insert_one(ceo_payload)
        print(f"[SUCCESS] Seeded CEO account: {ceo_email} / {ceo_password}")
    else:
        db.users.update_one({"_id": ceo_doc["_id"]}, {"$set": ceo_payload})
        print(f"[SUCCESS] CEO password reset on startup: {ceo_email} / {ceo_password}")

    # Branch admins are managed through Add User; never recreate deleted demo accounts.

    # ─── Migrate Legacy Leads Contact & Address Formats ──────────────────────
    try:
        from bson import ObjectId
        print("[MIGRATION] Checking for legacy leads to migrate...")
        cursor = db.leads.find({
            "$or": [
                {"phoneNumbers": {"$exists": False}},
                {"emailAddresses": {"$exists": False}},
                {"addresses": {"$exists": False}}
            ]
        })
        
        count = 0
        for lead in cursor:
            update_doc = {}
            
            # 1. Migrate phone
            if "phoneNumbers" not in lead:
                phone_list = []
                phone_val = lead.get("phone")
                if phone_val:
                    code = "+91"
                    num = phone_val
                    if phone_val.startswith("+"):
                        parts = phone_val.split(" ", 1)
                        if len(parts) == 2:
                            code = parts[0]
                            num = parts[1]
                    phone_list.append({
                        "contactType": lead.get("contactType", "Personal"),
                        "contactCode": code,
                        "contactNumber": num,
                        "isPreferred": True
                    })
                update_doc["phoneNumbers"] = phone_list
                
            # 2. Migrate email
            if "emailAddresses" not in lead:
                email_list = []
                email_val = lead.get("email")
                if email_val:
                    email_list.append({
                        "emailType": lead.get("emailType", "Personal"),
                        "emailAddress": email_val,
                        "isPreferred": True
                    })
                update_doc["emailAddresses"] = email_list
                
            # 3. Migrate addresses
            if "addresses" not in lead:
                addr_list = []
                addr1 = lead.get("addressLine1")
                if addr1 or lead.get("country") or lead.get("city"):
                    addr_list.append({
                        "addressType": lead.get("addressType", "Permanent"),
                        "isDefault": True,
                        "addressLine1": addr1 or "",
                        "addressLine2": lead.get("addressLine2", ""),
                        "country": lead.get("country", ""),
                        "state": lead.get("state", ""),
                        "city": lead.get("city", ""),
                        "zipcode": lead.get("zipcode", "")
                    })
                update_doc["addresses"] = addr_list
                
            if update_doc:
                db.leads.update_one({"_id": lead["_id"]}, {"$set": update_doc})
                count += 1
                
        if count > 0:
            print(f"[MIGRATION SUCCESS] Migrated {count} legacy leads to list formats.")
        else:
            print("[MIGRATION INFO] No legacy leads needed migration.")
    except Exception as ex:
        print(f"[MIGRATION ERROR] Failed to run legacy leads migration: {ex}")

    # ─── Migrate / Assign leadNo to Existing Leads ───────────────────────────
    try:
        print("[MIGRATION] Checking for leads without leadNo...")
        all_leads = list(db.leads.find().sort("createdAt", 1))
        
        # Check if any lead is missing leadNo
        leads_needing_no = [l for l in all_leads if "leadNo" not in l]
        
        if leads_needing_no:
            print(f"[MIGRATION] Found {len(leads_needing_no)} leads without leadNo. Assigning numbers...")
            max_lead = db.leads.find_one(sort=[("leadNo", -1)])
            current_next_no = (max_lead.get("leadNo") or 0) + 1 if max_lead else 1
            
            for i, lead in enumerate(all_leads):
                if "leadNo" in lead:
                    continue
                
                lead_no = current_next_no
                current_next_no += 1
                
                # Extract identifiers for this lead
                emails_to_check = set()
                if lead.get("email"):
                    emails_to_check.add(lead["email"].strip().lower())
                for em in lead.get("emailAddresses", []):
                    val = em.get("emailAddress")
                    if val:
                        emails_to_check.add(val.strip().lower())
                        
                phones_to_check = set()
                if lead.get("phone"):
                    phones_to_check.add(lead["phone"].strip())
                for pn in lead.get("phoneNumbers", []):
                    num = pn.get("contactNumber")
                    if num:
                        phones_to_check.add(num.strip())
                
                # Find matching leads in subsequent list
                matching_ids = [lead["_id"]]
                for other_lead in all_leads[i+1:]:
                    if "leadNo" in other_lead:
                        continue
                    
                    other_emails = set()
                    if other_lead.get("email"):
                        other_emails.add(other_lead["email"].strip().lower())
                    for em in other_lead.get("emailAddresses", []):
                        val = em.get("emailAddress")
                        if val:
                            other_emails.add(val.strip().lower())
                            
                    other_phones = set()
                    if other_lead.get("phone"):
                        other_phones.add(other_lead["phone"].strip())
                    for pn in other_lead.get("phoneNumbers", []):
                        num = pn.get("contactNumber")
                        if num:
                            other_phones.add(num.strip())
                            
                    if (emails_to_check & other_emails) or (phones_to_check & other_phones):
                        matching_ids.append(other_lead["_id"])
                        other_lead["leadNo"] = lead_no
                
                db.leads.update_many(
                    {"_id": {"$in": matching_ids}},
                    {"$set": {"leadNo": lead_no}}
                )
                lead["leadNo"] = lead_no
                
            print("[MIGRATION SUCCESS] Finished assigning leadNo to all existing leads.")
        else:
            print("[MIGRATION INFO] All existing leads already have leadNo assigned.")
    except Exception as ex:
        print(f"[MIGRATION ERROR] Failed to run leadNo migration: {ex}")

    # ─── Migrate branch-specific display codes (Surat -> SRT-01) ───────────
    try:
        print("[MIGRATION] Checking branch-specific lead codes...")
        branch_cache = {}
        sequence_by_branch = {}
        updated_count = 0
        for lead in db.leads.find().sort([("branchId", 1), ("createdAt", 1), ("_id", 1)]):
            branch_id = lead.get("branchId")
            cache_key = str(branch_id) if branch_id else "unassigned"
            if cache_key not in branch_cache:
                branch_cache[cache_key] = db.branches.find_one({"_id": branch_id}) if branch_id else None

            sequence_by_branch[cache_key] = sequence_by_branch.get(cache_key, 0) + 1
            sequence = sequence_by_branch[cache_key]
            lead_code = format_lead_code(branch_cache[cache_key], sequence)
            if lead.get("branchSequence") != sequence or lead.get("leadCode") != lead_code:
                db.leads.update_one(
                    {"_id": lead["_id"]},
                    {"$set": {"branchSequence": sequence, "leadCode": lead_code}},
                )
                updated_count += 1
        print(f"[MIGRATION SUCCESS] Updated {updated_count} branch-specific lead code(s).")
    except Exception as ex:
        print(f"[MIGRATION ERROR] Failed to assign branch-specific lead codes: {ex}")








from utils.countries import COUNTRIES

@app.get("/api/meta/countries")
def get_countries():
    """Returns a list of all countries with name, code, and dial code."""
    return COUNTRIES


@app.get("/api/health")
def get_health():
    """Diagnostic endpoint — tells you whether Atlas/local is reachable.

    Open /api/health on Vercel after deploy to see exactly why login is failing.
    """
    import time
    from utils.db import get_active_db_label, get_last_connect_errors, verify_db_connection

    label = get_active_db_label()
    health = {
        "ok": True,
        "activeDb": label,
        "env": os.environ.get("ENV", "development"),
        "vercel": bool(os.environ.get("VERCEL")),
        "timestamp": int(time.time()),
    }
    if label in ("BROKEN", "UNKNOWN"):
        try:
            verify_db_connection()
            health["activeDb"] = get_active_db_label()
        except Exception as err:
            health["ok"] = False
            health["error"] = f"{type(err).__name__}: {err}"
            health["connectErrors"] = get_last_connect_errors()
    else:
        try:
            ping = db.command("ping")
            health["ping"] = {"ok": ping.get("ok", 0)}
        except Exception as err:
            health["ok"] = False
            health["ping_error"] = f"{type(err).__name__}: {err}"
            health["connectErrors"] = get_last_connect_errors()
    return health


@app.post("/api/meta/states")
def get_states(payload: dict):
    """Fetch states for a country using countriesnow.space API."""
    import requests
    country = payload.get("country")
    if not country:
        return {"states": []}
    try:
        res = requests.post("https://countriesnow.space/api/v0.1/countries/states", json={"country": country}, timeout=10.0)
        if res.status_code == 200:
            data = res.json()
            if not data.get("error"):
                states = [s.get("name") for s in data.get("data", {}).get("states", [])]
                return {"states": sorted(states)}
    except Exception as e:
        print(f"Error fetching states: {e}")
    return {"states": []}


@app.post("/api/meta/cities")
def get_cities(payload: dict):
    """Fetch cities for a state in a country using countriesnow.space API."""
    import requests
    country = payload.get("country")
    state = payload.get("state")
    if not country or not state:
        return {"cities": []}
    try:
        res = requests.post("https://countriesnow.space/api/v0.1/countries/state/cities", json={"country": country, "state": state}, timeout=10.0)
        if res.status_code == 200:
            data = res.json()
            if not data.get("error"):
                cities = data.get("data", [])
                return {"cities": sorted(cities)}
    except Exception as e:
        print(f"Error fetching cities: {e}")
    return {"cities": []}


@app.get("/")
def read_root():
    return {"message": "Welcome to Pangaea Pathways CRM API — RBAC v2.0"}


if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("app:app", host="0.0.0.0", port=port, reload=True)
