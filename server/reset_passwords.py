"""
Reset ALL login credentials for Pangaea CRM.
Run with: python reset_passwords.py

CEO:    ceo@pangaeapathways.com / Admin@123
Admin:  admin@pangaea.com / admin123
"""
import bcrypt
from datetime import datetime, timezone
from utils.db import db

def make_hash(pwd: str) -> str:
    return bcrypt.hashpw(pwd.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

users = [
    {
        "email": "ceo@pangaeapathways.com",
        "name": "Pangaea CEO",
        "password": "Admin@123",
        "role": "CEO",
        "country": None,
        "branchId": None,
    },
    {
        "email": "admin@pangaea.com",
        "name": "Bhavya Admin",
        "password": "admin123",
        "role": "ADMIN",
        "country": None,
        "branchId": None,
    },
]

for u in users:
    hashed = make_hash(u["password"])
    existing = db.users.find_one({"email": u["email"]})
    if not existing:
        db.users.insert_one({
            "name": u["name"],
            "email": u["email"],
            "passwordHash": hashed,
            "role": u["role"],
            "country": u["country"],
            "branchId": u["branchId"],
            "emailVerifiedAt": datetime.now(timezone.utc),
            "totpEnabled": False,
            "totpSecret": None,
            "isActive": True,
            "createdAt": datetime.now(timezone.utc),
            "updatedAt": datetime.now(timezone.utc),
        })
        print(f"[CREATED] {u['email']}  |  role={u['role']}  |  password={u['password']}")
    else:
        db.users.update_one(
            {"email": u["email"]},
            {"$set": {
                "passwordHash": hashed,
                "totpEnabled": False,
                "totpSecret": None,
                "isActive": True,
                "role": u["role"],
                "name": u["name"],
                "updatedAt": datetime.now(timezone.utc),
            }}
        )
        print(f"[RESET]   {u['email']}  |  role={u['role']}  |  password={u['password']}")

total = db.users.count_documents({})
print(f"\nTotal users in DB: {total}")
print("\nDone! Now you can login with:")
print("  CEO:    ceo@pangaeapathways.com  /  Admin@123")
print("  Admin:  admin@pangaea.com        /  admin123")
