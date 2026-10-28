"""
Test login API via HTTP using urllib.
"""
import json
import urllib.request
import urllib.error

URL = "http://localhost:8000/api/auth/login"

tests = [
    ("ceo@pangaeapathways.com", "Admin@123"),
    ("admin@pangaea.com", "admin123"),
]

for email, pwd in tests:
    print()
    print("=" * 50)
    print(f"TEST: email={email}  password={pwd}")
    data = json.dumps({"email": email, "password": pwd}).encode("utf-8")
    req = urllib.request.Request(
        URL,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req) as resp:
            body = resp.read().decode("utf-8")
            cookies = resp.headers.get_all("Set-Cookie") or []
            print(f"  STATUS: {resp.status}")
            print(f"  RESPONSE BODY: {body}")
            print(f"  SET-COOKIE headers count: {len(cookies)}")
            for c in cookies:
                print(f"    -> {c[:100]}")
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8")
        print(f"  HTTP ERROR STATUS: {e.code}")
        print(f"  ERROR BODY: {err_body}")
    except Exception as e:
        print(f"  EXCEPTION: {type(e).__name__}: {e}")
