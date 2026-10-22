"""
Simulate the EXACT login flow the FastAPI route does.
1. Load env + db + auth_utils same as app.py does
2. Call exactly like auth.py /login does
"""
import os, sys

# Step 1: load env like app.py
from dotenv import load_dotenv
load_dotenv()

# Step 2: import same chain as app.py
from utils.db import db
from utils.auth_utils import verify_password
import bcrypt

print("[1] Testing auth_utils.verify_password vs direct bcrypt.checkpw")
print()

user = db.users.find_one({"email": "ceo@pangaeapathways.com"})
pwd = "Admin@123"
stored = user["passwordHash"]

# Method A: direct bcrypt
ok_a = bcrypt.checkpw(pwd.encode(), stored.encode())
print(f"  Direct bcrypt (encode both): {ok_a}")

# Method B: using the auth_utils verify_password function (exact same import as route)
try:
    ok_b = verify_password(pwd, stored)
    print(f"  auth_utils.verify_password:  {ok_b}")
except Exception as e:
    print(f"  auth_utils.verify_password EXCEPTION: {type(e).__name__} {e}")

# Method C: check if SESSION_SECRET loads (import create_access_token uses it)
from utils.auth_utils import create_access_token
try:
    tok = create_access_token({"sub": "test"})
    print()
    print(f"[2] create_access_token() works OK: len={len(tok)}")
except Exception as e:
    print()
    print(f"[2] create_access_token() EXCEPTION: {type(e).__name__} {e}")

# Step 3: check pydantic schema UserLogin validates Admin@123 (the issue!)
print()
print("[3] Check if UserLogin schema accepts 'Admin@123'...")
from models.schemas import UserLogin
try:
    validated = UserLogin(email="ceo@pangaeapathways.com", password="Admin@123")
    print(f"  UserLogin validated OK: email={validated.email} password_len={len(validated.password)}")
except Exception as e:
    print(f"  UserLogin validation FAIL: {type(e).__name__} {e}")

# Also test "admin123" for admin user
from models.schemas import UserLogin
try:
    validated2 = UserLogin(email="admin@pangaea.com", password="admin123")
    print(f"  Admin UserLogin validated OK: email={validated2.email} password_len={len(validated2.password)}")
except Exception as e:
    print(f"  Admin UserLogin validation FAIL: {type(e).__name__} {e}")

print()
print("[4] Finally: simulate the exact auth route logic...")
creds_pwd = "Admin@123"
user_from_db = db.users.find_one({"email": "ceo@pangaeapathways.com"})
ok_final = bool(user_from_db) and verify_password(creds_pwd, user_from_db.get("passwordHash", ""))
print(f"  Exact route check: user_found={bool(user_from_db)}  password_match={verify_password(creds_pwd, user_from_db.get('passwordHash',''))}  LOGIN_POSSIBLE={ok_final}")
