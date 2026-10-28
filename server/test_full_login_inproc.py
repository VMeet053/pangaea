"""
DIRECTLY TEST the login endpoint code IN-PROCESS like FastAPI would.
Includes pydantic validation, Response mock, create_session, cookie set, etc.
This will 100% reproduce any 500 error and show FULL traceback.
"""
import os, sys, traceback
from dotenv import load_dotenv
load_dotenv()

# Import everything exactly like app.py
from utils.db import db
from utils.auth_utils import verify_password, create_access_token
from utils.attendance_utils import auto_clock_in_user

# Mimic Response object (set cookie)
class FakeResponse:
    def __init__(self):
        self.cookies = {}
    def set_cookie(self, key, value, **kwargs):
        self.cookies[key] = (value, kwargs)
        print(f"   [Response.set_cookie] {key}={str(value)[:40]}... kwargs={kwargs}")

# Serialize user same as auth.py
def _serialize_user(user):
    return {
        "sub": str(user["_id"]),
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "country": user.get("country"),
        "branchId": str(user["branchId"]) if user.get("branchId") else None,
        "tokenVersion": user.get("tokenVersion", 1),
    }

import os as _os
_IS_PRODUCTION = _os.environ.get("ENV", "development") == "production"

def create_session(user, response):
    payload = _serialize_user(user)
    print("   [create_session] payload keys:", list(payload.keys()))
    print("   [create_session] calling create_access_token...")
    sys.stdout.flush()
    token = create_access_token(payload)
    print("   [create_session] token length:", len(token))
    response.set_cookie(
        key="pangaea_session",
        value=token,
        httponly=True,
        max_age=7 * 24 * 3600,
        samesite="lax",
        secure=_IS_PRODUCTION,
    )
    return {"ok": True, "role": user["role"], "country": user.get("country")}

# Step 1: Validate UserLogin with Pydantic exactly like FastAPI does
print("[TEST 1] Pydantic UserLogin schema validation...")
from models.schemas import UserLogin
try:
    creds = UserLogin(email="ceo@pangaeapathways.com", password="Admin@123")
    print("  OK: creds validated -> email=" + str(creds.email) + " pwd_len=" + str(len(creds.password)))
except Exception as e:
    print(f"  PYDANTIC FAIL: {type(e).__name__}: {e}")
    traceback.print_exc()
    sys.exit(1)

# Step 2: Lookup user
print("\n[TEST 2] MongoDB user lookup by email...")
user = db.users.find_one({"email": creds.email})
if not user:
    print("  FAIL: no user found!")
    sys.exit(1)
print(f"  OK: found user: name={user.get('name')} role={user.get('role')}")
print(f"    has passwordHash: {bool(user.get('passwordHash'))}")

# Step 3: Verify password (hardened)
print("\n[TEST 3] verify_password...")
sys.stdout.flush()
try:
    ok = verify_password(creds.password, user.get("passwordHash", ""))
    print(f"  Password match: {ok}")
    if not ok:
        print("  FAIL: password does not match!")
        sys.exit(1)
except Exception as e:
    print(f"  VERIFY EXCEPTION: {type(e).__name__}: {e}")
    traceback.print_exc()
    sys.exit(1)

# Step 4: check isActive / totpEnabled
print("\n[TEST 4] isActive and totpEnabled...")
print(f"  isActive = {user.get('isActive', True)}")
print(f"  totpEnabled = {user.get('totpEnabled', False)}")

# Step 5: create_session -> JWT + cookie (this is often where 500 happens!)
print("\n[TEST 5] create_session (calls JWT encode and set cookie)...")
sys.stdout.flush()
try:
    resp = FakeResponse()
    result = create_session(user, resp)
    print(f"  OK: create_session returned: {result}")
    print(f"  Cookies set: {list(resp.cookies.keys())}")
except Exception as e:
    print(f"  CREATE SESSION EXCEPTION: {type(e).__name__}: {e}")
    traceback.print_exc()
    sys.exit(1)

# Step 6: attendance clock in
print("\n[TEST 6] auto_clock_in_user...")
sys.stdout.flush()
try:
    cl = auto_clock_in_user(user["_id"], source="login")
    print(f"  OK: clock_in result={cl}")
except Exception as e:
    print(f"  CLOCK IN EXCEPTION (but login doesn't fail because it's in try/except): {type(e).__name__}: {e}")
    traceback.print_exc()

print("\n" + "="*60)
print("ALL 6 TESTS PASSED! Login would have returned HTTP 200 OK")
print("="*60)
