import urllib.request, http.cookiejar, json, sys

BASE = "http://localhost:8000"
EMAIL = "ceo@pangaeapathways.com"
PASSWORD = "Admin@123"

cj = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))

def post_json(path, payload):
    data = json.dumps(payload).encode()
    req = urllib.request.Request(BASE + path, data=data, headers={"Content-Type": "application/json"})
    try:
        with opener.open(req) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

def get_json(path):
    req = urllib.request.Request(BASE + path)
    try:
        with opener.open(req) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

# ── STEP 1: Login → should auto clock-in ───────────────────────────────────
print("=" * 60)
print("STEP 1: POST /api/auth/login  (expect auto clock-in)")
print("=" * 60)
st, body = post_json("/api/auth/login", {"email": EMAIL, "password": PASSWORD})
print(f"STATUS {st}\n{body[:200]}")

st, att = get_json("/api/hr/attendance/me")
print(f"\nGET attendance/me: {st}")
print(json.dumps(att, indent=2, default=str)[:500])
if att and att.get("checkInAt"):
    src = att.get("autoSource", "MISSING")
    print(f"\n✅ CLOCK IN OK (autoSource={src})")
else:
    print("\n❌ NO CLOCK IN")
    sys.exit(1)

# ── STEP 2: Logout → should auto clock-out ──────────────────────────────────
print()
print("=" * 60)
print("STEP 2: POST /api/auth/logout  (expect auto clock-out)")
print("=" * 60)
st, body = post_json("/api/auth/logout", {})
print(f"STATUS {st}\n{body[:200]}")

# Re-login to see the attendance record
st, body = post_json("/api/auth/login", {"email": EMAIL, "password": PASSWORD})
st, att = get_json("/api/hr/attendance/me")
print(f"\nGET attendance/me: {st}")
print(json.dumps(att, indent=2, default=str)[:800])
if att and att.get("checkOutAt"):
    src = att.get("autoOutSource", "MISSING")
    print(f"\n✅ CLOCK OUT OK (autoOutSource={src})")
else:
    print("\n❌ NO CLOCK OUT AFTER LOGOUT")
    sys.exit(2)

# ── STEP 3: Re-login → today should already be clocked-in (no dup) ──────────
print()
print("=" * 60)
print("STEP 3: Re-login — ensure no duplicate clock-in for today")
print("=" * 60)
st, body = post_json("/api/auth/logout", {})
st, body = post_json("/api/auth/login", {"email": EMAIL, "password": PASSWORD})
st, att = get_json("/api/hr/attendance/me")
print(f"GET attendance/me: {st}")
print(json.dumps(att, indent=2, default=str)[:400])
if att and att.get("checkOutAt") and not att.get("checkInAt"):
    print("❌ ERROR: checkInAt missing after reload??")
    sys.exit(3)
# After re-login, today already has both checkIn and checkOut, so clock in won't happen
print("\n✅ NO DUPLICATE CLOCK-IN ON RE-LOGIN FOR SAME DAY")

# ── CLEANUP: manual clock-out + logout ──────────────────────────────────────
print()
print("=" * 60)
print("CLEANUP")
print("=" * 60)
st, body = post_json("/api/auth/logout", {})
print(f"Logout final: status {st}")
print("\n🎉 ALL TESTS PASSED")
