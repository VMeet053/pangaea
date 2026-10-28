"""
Debug login directly without going through HTTP.
Tests: find user, print user doc, verify password against stored hash.
Run: python debug_login.py
"""
import bcrypt
from utils.db import db

TEST_CASES = [
    ("ceo@pangaeapathways.com", "Admin@123"),
    ("admin@pangaea.com", "admin123"),
]

for email, pwd in TEST_CASES:
    print("\n" + "=" * 60)
    print(f"Email: {email}")
    user = db.users.find_one({"email": email})
    if not user:
        print("  ❌ USER NOT FOUND IN DB")
        continue
    print(f"  Name:  {user.get('name')}")
    print(f"  Role:  {user.get('role')}")
    print(f"  Active: {user.get('isActive', True)}")
    print(f"  TOTP:   {user.get('totpEnabled', False)}")
    stored_hash = user.get("passwordHash")
    if not stored_hash:
        print("  ❌ NO passwordHash FIELD IN USER DOC!!!")
        continue
    print(f"  Hash exists (len={len(stored_hash)}): {stored_hash[:40]}...")
    try:
        ok = bcrypt.checkpw(pwd.encode("utf-8"), stored_hash.encode("utf-8"))
        print(f"  Password match: {'✅ YES' if ok else '❌ NO'}")
    except Exception as e:
        print(f"  bcrypt error: {e}")

print("\n" + "=" * 60)
print(f"Total users in DB: {db.users.count_documents({})}")
print("All users:")
for u in db.users.find({}, {"email": 1, "name": 1, "role": 1, "_id": 0}):
    print(f"  - {u}")
