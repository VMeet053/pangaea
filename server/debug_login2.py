"""
Debug login directly - no unicode chars for terminal safety.
"""
import bcrypt
from utils.db import db

TEST_CASES = [
    ("ceo@pangaeapathways.com", "Admin@123"),
    ("admin@pangaea.com", "admin123"),
]

for email, pwd in TEST_CASES:
    print("\n" + "=" * 60)
    print("Email:", email)
    user = db.users.find_one({"email": email})
    if not user:
        print("  ERROR: USER NOT FOUND IN DB")
        continue
    print("  Name: ", user.get("name"))
    print("  Role: ", user.get("role"))
    print("  Active:", user.get("isActive", True))
    print("  TOTP:  ", user.get("totpEnabled", False))
    stored_hash = user.get("passwordHash")
    if not stored_hash:
        print("  ERROR: NO passwordHash FIELD IN USER DOC!!!")
        print("  Keys in doc:", list(user.keys()))
        continue
    print("  Hash length:", len(stored_hash))
    print("  Hash prefix:", stored_hash[:30])
    try:
        ok = bcrypt.checkpw(pwd.encode("utf-8"), stored_hash.encode("utf-8"))
        print("  Password match:", "YES" if ok else "NO")
    except Exception as e:
        print("  bcrypt exception:", type(e).__name__, str(e))
        # Try without encode
        try:
            ok2 = bcrypt.checkpw(pwd.encode("utf-8"), stored_hash)
            print("  Retry without encode hash: match=", "YES" if ok2 else "NO")
        except Exception as e2:
            print("  Retry also failed:", type(e2).__name__, str(e2))

print("\n" + "=" * 60)
print("Total users:", db.users.count_documents({}))
