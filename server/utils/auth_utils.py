import jwt
from datetime import datetime, timedelta, timezone
import bcrypt
import os
import pyotp

SECRET_KEY = os.environ.get("SESSION_SECRET")
if not SECRET_KEY:
    print("[WARNING] SESSION_SECRET environment variable is not set. Using fallback development key.")
    SECRET_KEY = "pangaea_default_fallback_session_secret_change_in_production"
ALGORITHM = "HS256"

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not plain_password or not hashed_password:
        return False
    try:
        p = plain_password.encode('utf-8')
        if isinstance(hashed_password, bytes):
            h = hashed_password
        else:
            h = hashed_password.encode('utf-8')
        return bool(bcrypt.checkpw(p, h))
    except Exception:
        try:
            return bool(bcrypt.checkpw(plain_password.encode('utf-8'), hashed_password.encode('utf-8')))
        except Exception:
            return False

def create_access_token(data: dict, expires_delta: timedelta = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(days=7)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def decode_access_token(token: str):
    try:
        decoded_token = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return decoded_token
    except jwt.PyJWTError:
        return None

def generate_totp_secret():
    return pyotp.random_base32()
