"""
Auth routes: login, Google OAuth, hierarchical account creation, MFA, logout.

Role hierarchy:
  CEO → creates → DIRECTOR (assigns country)
  DIRECTOR → creates → BRANCH_ADMIN (in own country only)
  Other custom roles need explicit Users & Team > Entry permission and stay within their assigned scope.
"""
from fastapi import APIRouter, Response, Request, HTTPException, Depends, BackgroundTasks
from bson import ObjectId
from pymongo import ReturnDocument
import os
import logging
from datetime import datetime, timezone
import pyotp
import base64
from io import BytesIO
import qrcode

from utils.db import db
from utils.permissions import user_has_permission
from utils.auth_utils import hash_password, verify_password, create_access_token, generate_totp_secret, decode_access_token
from utils.google_auth import verify_google_token
from utils.attendance_utils import auto_clock_in_user, auto_clock_out_user
import random
from models.schemas import (
    UserCreate, UserLogin, VerifyMfa, VerifyEnableMfa,
    CreateUserByAdmin, GoogleAuthRequest,
    ForgotPasswordRequest, VerifyForgotPasswordOTP, ResetPasswordRequest
)
from middleware.auth import get_current_user
from utils.rate_limiter import limiter

router = APIRouter(prefix="/api/auth", tags=["auth"])
logger = logging.getLogger(__name__)


def _has_explicit_team_entry(user: dict) -> bool:
    """Custom access roles may create accounts only when Team > Entry is granted."""
    return bool((user.get("accessRoleId") or user.get("individualPermissions")) and user_has_permission(user, "team", "entry"))


def _can_create_accounts(user: dict) -> bool:
    return user.get("role") in ("CEO", "DIRECTOR") or _has_explicit_team_entry(user)


def _can_assign_scoped_branch(user: dict, branch: dict) -> bool:
    """Keep custom account creators within their assigned branches or country."""
    if user.get("role") == "CEO":
        return True
    if user.get("role") == "DIRECTOR":
        return str(branch.get("country") or "").strip().casefold() == str(user.get("country") or "").strip().casefold()

    assigned_ids = {str(value) for value in (user.get("assignedBranchIds") or []) if value}
    if assigned_ids:
        return str(branch.get("_id")) in assigned_ids
    assigned_country = str(user.get("country") or "").strip().casefold()
    branch_country = str(branch.get("country") or "").strip().casefold()
    return bool(assigned_country and assigned_country == branch_country)

# ─── Helpers ─────────────────────────────────────────────────────────────────

def _serialize_user(user: dict) -> dict:
    """Return a JSON-safe user dict for the session payload."""
    return {
        "sub": str(user["_id"]),
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "country": user.get("country"),
        "branchId": str(user["branchId"]) if user.get("branchId") else None,
        "tokenVersion": user.get("tokenVersion", 1),
    }

def _advance_session_version(user_id, expected_version=None, return_before=False):
    """Advance a user's session version using DocumentDB-compatible updates."""
    return_document = ReturnDocument.BEFORE if return_before else ReturnDocument.AFTER

    if expected_version is not None:
        updated_user = db.users.find_one_and_update(
            {"_id": user_id, "tokenVersion": expected_version},
            {"$inc": {"tokenVersion": 1}},
            return_document=return_document,
        )
        if updated_user:
            return updated_user

        # Older users may not have tokenVersion stored; their sessions default to 1.
        # Match that legacy state explicitly, without aggregation update pipelines.
        if expected_version == 1:
            return db.users.find_one_and_update(
                {
                    "_id": user_id,
                    "$or": [
                        {"tokenVersion": {"$exists": False}},
                        {"tokenVersion": None},
                    ],
                },
                {"$set": {"tokenVersion": 2}},
                return_document=return_document,
            )
        return None

    updated_user = db.users.find_one_and_update(
        {
            "_id": user_id,
            "isActive": {"$ne": False},
            "$or": [
                {"tokenVersion": {"$exists": False}},
                {"tokenVersion": None},
            ],
        },
        {"$set": {"tokenVersion": 2}},
        return_document=return_document,
    )
    if updated_user:
        return updated_user

    return db.users.find_one_and_update(
        {"_id": user_id, "isActive": {"$ne": False}},
        {"$inc": {"tokenVersion": 1}},
        return_document=return_document,
    )

import os as _os
_IS_PRODUCTION = _os.environ.get("ENV", "development") == "production"

def create_session(user: dict, response: Response):
    """Revoke older sessions, then create the user's only active session."""
    user = _advance_session_version(user["_id"])
    if not user:
        raise HTTPException(status_code=403, detail="Account has been deactivated")

    payload = _serialize_user(user)
    token = create_access_token(payload)
    response.set_cookie(
        key="pangaea_session",
        value=token,
        httponly=True,
        max_age=7 * 24 * 3600,
        samesite="lax",
        secure=_IS_PRODUCTION,  # True in production, False in development
    )
    return {"ok": True, "role": user["role"], "country": user.get("country")}


def ensure_login_attendance(user: dict, source: str) -> None:
    """Keep daily auto check-in working when an existing session is restored."""
    try:
        auto_clock_in_user(user["_id"], source=source)
    except Exception:
        # Authentication should remain available, but the attendance failure
        # must be visible to operators instead of being silently discarded.
        logger.exception(
            "Automatic attendance check-in failed (source=%s, user_id=%s)",
            source,
            user.get("_id"),
        )

# ─── Standard Email/Password Login ────────────────────────────────────────────

@router.post("/login")
def login(creds: UserLogin, response: Response):
    import traceback
    from pymongo.errors import PyMongoError, ServerSelectionTimeoutError, OperationFailure
    response.delete_cookie("pangaea_mfa_pending")
    try:
        print("STEP 1: start login for email=" + str(creds.email))
        user = db.users.find_one({"email": creds.email})
        print("STEP 2: user_found=" + str(bool(user)))
        if not user:
            raise HTTPException(status_code=401, detail="Invalid credentials (email not found)")

        print("STEP 3: calling verify_password...")
        pwd_ok = verify_password(creds.password, user.get("passwordHash", ""))
        print("STEP 4: password_match=" + str(pwd_ok))
        if not pwd_ok:
            raise HTTPException(status_code=401, detail="Invalid credentials (wrong password)")

        if not user.get("isActive", True):
            raise HTTPException(status_code=403, detail="Account has been deactivated")

        if user.get("totpEnabled"):
            response.set_cookie(key="pangaea_mfa_pending", value=str(user["_id"]), httponly=True, max_age=600, samesite="lax", secure=_IS_PRODUCTION)
            return {"needsMfa": True}

        print("STEP 5: calling create_session...")
        result = create_session(user, response)
        print("STEP 6: session created. calling auto_clock_in...")
        ensure_login_attendance(user, source="login")
        print("STEP 7: LOGIN SUCCESS role=" + str(user.get("role")))
        return result
    except (HTTPException, PyMongoError, ServerSelectionTimeoutError, OperationFailure):
        raise
    except Exception as e:
        tb = traceback.format_exc()
        print("!!! [LOGIN UNHANDLED EXCEPTION] !!!")
        print(tb)
        raise HTTPException(
            status_code=500,
            detail="SERVER ERROR: " + type(e).__name__ + ": " + str(e)
        )

# ─── Google OAuth: Sign In ─────────────────────────────────────────────────

@router.post("/google/login")
def google_login(req: GoogleAuthRequest, response: Response, _rl=Depends(limiter.limit(5, 60))):
    """
    User signs in with Google. Verifies the ID token server-side,
    finds the user by googleId or email, creates a session.
    """
    response.delete_cookie("pangaea_mfa_pending")
    try:
        google_data = verify_google_token(req.credential)
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

    # Find user by googleId first, then fallback to email
    user = db.users.find_one({"googleId": google_data["googleId"]})
    if not user:
        user = db.users.find_one({"email": google_data["email"]})
        if user:
            # Link existing account to Google
            db.users.update_one(
                {"_id": user["_id"]},
                {"$set": {"googleId": google_data["googleId"], "emailVerifiedAt": datetime.now(timezone.utc)}}
            )
            user = db.users.find_one({"_id": user["_id"]})

    if not user:
        raise HTTPException(
            status_code=404,
            detail="No account found. Please ask your CEO or Director to create your account."
        )

    if not user.get("isActive", True):
        raise HTTPException(status_code=403, detail="Account has been deactivated")

    if user.get("totpEnabled"):
        response.set_cookie(key="pangaea_mfa_pending", value=str(user["_id"]), httponly=True, max_age=600, samesite="lax", secure=_IS_PRODUCTION)
        return {"needsMfa": True}

    result = create_session(user, response)
    ensure_login_attendance(user, source="google_login")
    return result

# ─── Google OAuth: Create Account (hierarchical) ───────────────────────────

@router.post("/google/create-account")
def google_create_account(
    req: GoogleAuthRequest,
    response: Response,
    current_user=Depends(get_current_user)
):
    """
    Authenticated users create an account for someone else using their Google account.
    CEO and Directors use the role hierarchy; custom roles need explicit team entry permission.
    The NEW user signs in with Google, and their Google credential is sent here.
    """
    custom_team_creator = _has_explicit_team_entry(current_user)
    if not _can_create_accounts(current_user):
        raise HTTPException(status_code=403, detail="You need Users & Team entry permission to create accounts")

    try:
        google_data = verify_google_token(req.credential)
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))

    # Validate role hierarchy
    if req.role == "DIRECTOR":
        if current_user["role"] != "CEO":
            raise HTTPException(status_code=403, detail="Only CEO can create Director accounts")
        if not req.branchId:
            raise HTTPException(status_code=400, detail="Branch is required for Director accounts")
        branch = db.branches.find_one({"_id": ObjectId(req.branchId)})
        if not branch:
            raise HTTPException(status_code=404, detail="Branch not found")
        country = branch.get("country")
        branch_id = ObjectId(req.branchId)

    elif req.role in ("BRANCH_ADMIN", "ADMIN"):
        if current_user["role"] not in ("CEO", "DIRECTOR") and not custom_team_creator:
            raise HTTPException(status_code=403, detail="You do not have permission to create Branch Admin accounts")
        if not req.branchId:
            raise HTTPException(status_code=400, detail="Branch is required for Branch Admin accounts")
        if not ObjectId.is_valid(req.branchId):
            raise HTTPException(status_code=400, detail="Invalid branch ID")
        branch = db.branches.find_one({"_id": ObjectId(req.branchId)})
        if not branch:
            raise HTTPException(status_code=404, detail="Branch not found")
        if current_user["role"] == "DIRECTOR" and branch.get("country") != current_user.get("country"):
            raise HTTPException(status_code=403, detail="Cannot assign admin to branch outside your country")
        if custom_team_creator and current_user["role"] not in ("CEO", "DIRECTOR") and not _can_assign_scoped_branch(current_user, branch):
            raise HTTPException(status_code=403, detail="You can only assign accounts to your permitted branches")
        country = current_user.get("country")
        if current_user["role"] == "CEO":
            country = branch.get("country")
        elif current_user["role"] not in ("CEO", "DIRECTOR"):
            country = branch.get("country")
        branch_id = ObjectId(req.branchId)

    elif req.role == "HR":
        if current_user["role"] not in ("CEO", "DIRECTOR") and not custom_team_creator:
            raise HTTPException(status_code=403, detail="You do not have permission to create HR accounts")
        
        # Scope assignment
        if current_user["role"] == "CEO":
            country = req.country or None
            branch_id = ObjectId(req.branchId) if req.branchId else None
            if branch_id:
                branch = db.branches.find_one({"_id": branch_id})
                if not branch:
                    raise HTTPException(status_code=404, detail="Branch not found")
                if country and branch.get("country") != country:
                    raise HTTPException(status_code=400, detail="Branch country does not match assigned country")
                if not country:
                    country = branch.get("country")
        elif current_user["role"] == "DIRECTOR":
            # Director is creating: country is auto-assigned
            country = current_user.get("country")
            branch_id = ObjectId(req.branchId) if req.branchId else None
            if branch_id:
                branch = db.branches.find_one({"_id": branch_id})
                if not branch:
                    raise HTTPException(status_code=404, detail="Branch not found")
                if branch.get("country") != current_user.get("country"):
                    raise HTTPException(status_code=403, detail="Cannot assign HR to branch outside your country")
        else:
            if not req.branchId:
                raise HTTPException(status_code=400, detail="A branch is required for your account scope")
            if not ObjectId.is_valid(req.branchId):
                raise HTTPException(status_code=400, detail="Invalid branch ID")
            branch = db.branches.find_one({"_id": ObjectId(req.branchId)})
            if not branch:
                raise HTTPException(status_code=404, detail="Branch not found")
            if not _can_assign_scoped_branch(current_user, branch):
                raise HTTPException(status_code=403, detail="You can only assign accounts to your permitted branches")
            country = branch.get("country")
            branch_id = ObjectId(req.branchId)
    else:
        raise HTTPException(status_code=400, detail="Invalid role. Must be DIRECTOR, BRANCH_ADMIN, ADMIN, or HR")


    # Check not already registered
    if db.users.find_one({"$or": [{"email": google_data["email"]}, {"googleId": google_data["googleId"]}]}):
        raise HTTPException(status_code=400, detail="This Google account is already registered")

    new_user = {
        "email": google_data["email"],
        "name": google_data["name"],
        "googleId": google_data["googleId"],
        "passwordHash": None,
        "role": req.role,
        "country": country,
        "state": req.state,
        "city": req.city,
        "area": req.area,
        "branchId": branch_id,
        "createdBy": current_user["_id"],
        "emailVerifiedAt": datetime.now(timezone.utc),
        "isActive": True,
        "totpEnabled": False,
        "totpSecret": None,
        "createdAt": datetime.now(timezone.utc),
        "updatedAt": datetime.now(timezone.utc),
    }

    result = db.users.insert_one(new_user)
    new_user["_id"] = result.inserted_id
    return create_session(new_user, response)

# ─── Admin Creates Account With Email+Password (for Director/BRANCH_ADMIN/HR) ───

@router.post("/create-user")
def create_user_by_admin(
    data: CreateUserByAdmin,
    current_user=Depends(get_current_user)
):
    """
    CEO creates Director, Branch Admin or HR accounts (email/password).
    Directors and explicitly authorized custom roles can create scoped Branch Admin or HR accounts.
    The new user can later link their Google account on first login.
    """
    custom_team_creator = _has_explicit_team_entry(current_user)
    if not _can_create_accounts(current_user):
        raise HTTPException(status_code=403, detail="You need Users & Team entry permission to create accounts")

    if data.role == "CEO":
        raise HTTPException(status_code=403, detail="CEO accounts cannot be created via this endpoint")

    if data.role == "DIRECTOR":
        if current_user["role"] != "CEO":
            raise HTTPException(status_code=403, detail="Only CEO can create Director accounts")
        if not data.branchId:
            raise HTTPException(status_code=400, detail="Branch is required when creating a Director account")
        branch = db.branches.find_one({"_id": ObjectId(data.branchId)})
        if not branch:
            raise HTTPException(status_code=404, detail="Branch not found")
        country = branch.get("country")
        branch_id = ObjectId(data.branchId)

    elif data.role in ("BRANCH_ADMIN", "ADMIN"):
        if current_user["role"] not in ("CEO", "DIRECTOR") and not custom_team_creator:
            raise HTTPException(status_code=403, detail="You do not have permission to create Branch Admin accounts")
        if not data.branchId:
            raise HTTPException(status_code=400, detail="Branch is required when creating a Branch Admin account")
        if not ObjectId.is_valid(data.branchId):
            raise HTTPException(status_code=400, detail="Invalid branch ID")
        branch = db.branches.find_one({"_id": ObjectId(data.branchId)})
        if not branch:
            raise HTTPException(status_code=404, detail="Branch not found")
        if current_user["role"] == "DIRECTOR" and branch.get("country") != current_user.get("country"):
            raise HTTPException(status_code=403, detail="Cannot assign admin to branch outside your country")
        if custom_team_creator and current_user["role"] not in ("CEO", "DIRECTOR") and not _can_assign_scoped_branch(current_user, branch):
            raise HTTPException(status_code=403, detail="You can only assign accounts to your permitted branches")
        country = branch.get("country")
        branch_id = ObjectId(data.branchId)

    elif data.role == "HR":
        if current_user["role"] not in ("CEO", "DIRECTOR") and not custom_team_creator:
            raise HTTPException(status_code=403, detail="You do not have permission to create HR accounts")
        
        if current_user["role"] == "CEO":
            country = data.country or None
            branch_id = ObjectId(data.branchId) if data.branchId else None
            if branch_id:
                branch = db.branches.find_one({"_id": branch_id})
                if not branch:
                    raise HTTPException(status_code=404, detail="Branch not found")
                if country and branch.get("country") != country:
                    raise HTTPException(status_code=400, detail="Branch country does not match assigned country")
                if not country:
                    country = branch.get("country")
        elif current_user["role"] == "DIRECTOR":
            # Director is creating: country is inherited
            country = current_user.get("country")
            branch_id = ObjectId(data.branchId) if data.branchId else None
            if branch_id:
                branch = db.branches.find_one({"_id": branch_id})
                if not branch:
                    raise HTTPException(status_code=404, detail="Branch not found")
                if branch.get("country") != current_user.get("country"):
                    raise HTTPException(status_code=403, detail="Cannot assign HR to branch outside your country")
        else:
            if not data.branchId:
                raise HTTPException(status_code=400, detail="A branch is required for your account scope")
            if not ObjectId.is_valid(data.branchId):
                raise HTTPException(status_code=400, detail="Invalid branch ID")
            branch = db.branches.find_one({"_id": ObjectId(data.branchId)})
            if not branch:
                raise HTTPException(status_code=404, detail="Branch not found")
            if not _can_assign_scoped_branch(current_user, branch):
                raise HTTPException(status_code=403, detail="You can only assign accounts to your permitted branches")
            country = branch.get("country")
            branch_id = ObjectId(data.branchId)
    else:
        raise HTTPException(status_code=400, detail="Invalid role. Must be DIRECTOR, BRANCH_ADMIN, ADMIN, or HR")


    if db.users.find_one({"email": data.email}):
        raise HTTPException(status_code=400, detail="Email already registered")

    new_user = {
        "email": data.email,
        "name": data.name,
        "passwordHash": hash_password(data.password),
        "googleId": None,
        "role": data.role,
        "country": country,
        "state": data.state,
        "city": data.city,
        "area": data.area,
        "branchId": branch_id,
        "createdBy": current_user["_id"],
        "emailVerifiedAt": datetime.now(timezone.utc),
        "isActive": True,
        "totpEnabled": False,
        "totpSecret": None,
        "createdAt": datetime.now(timezone.utc),
        "updatedAt": datetime.now(timezone.utc),
    }

    result = db.users.insert_one(new_user)
    return {"message": "Account created successfully", "userId": str(result.inserted_id)}

# ─── Forgot Password / Reset Password ──────────────────────────────────────────

@router.post("/forgot-password")
def forgot_password(req: ForgotPasswordRequest, background_tasks: BackgroundTasks, _rl=Depends(limiter.limit(3, 60))):
    from utils.email_utils import send_otp_email

    user = db.users.find_one({"email": req.email})
    if not user:
        # Return success to prevent email enumeration
        return {"message": "If an account exists, an OTP has been sent."}

    otp = str(random.randint(100000, 999999))

    # Store OTP in DB FIRST so it's ready before email is sent
    db.passwordResets.update_one(
        {"email": req.email},
        {
            "$set": {
                "otp": hash_password(otp),
                "createdAt": datetime.now(timezone.utc)
            }
        },
        upsert=True
    )

    # Send email in background — does NOT block the response (fixes 504 timeout)
    def send_email_task(email: str, otp_code: str):
        sent = send_otp_email(email, otp_code)
        if not sent:
            print("[OTP EMAIL] Password-reset email was not accepted by the configured provider.")
        if not sent and not _IS_PRODUCTION:
            print(f"\n========================================================")
            print(f"[DEV FALLBACK] PASSWORD RESET OTP FOR {email} IS: {otp_code}")
            print(f"========================================================\n")

    background_tasks.add_task(send_email_task, req.email, otp)

    return {"message": "If an account exists, an OTP has been sent."}

@router.post("/verify-reset-otp")
def verify_reset_otp(req: VerifyForgotPasswordOTP, _rl=Depends(limiter.limit(5, 60))):
    reset_doc = db.passwordResets.find_one({"email": req.email})
    if not reset_doc:
        raise HTTPException(status_code=400, detail="Invalid or expired OTP.")
        
    # Check if expired (e.g. 15 mins = 900 seconds)
    age = (datetime.now(timezone.utc) - reset_doc["createdAt"].replace(tzinfo=timezone.utc)).total_seconds()
    if age > 900:
        db.passwordResets.delete_one({"email": req.email})
        raise HTTPException(status_code=400, detail="OTP has expired.")
        
    if not verify_password(req.otp, reset_doc["otp"]):
        raise HTTPException(status_code=400, detail="Invalid OTP.")
        
    return {"message": "OTP verified successfully."}

@router.post("/reset-password")
def reset_password(req: ResetPasswordRequest, _rl=Depends(limiter.limit(3, 60))):
    reset_doc = db.passwordResets.find_one({"email": req.email})
    if not reset_doc:
        raise HTTPException(status_code=400, detail="Invalid or expired request.")
        
    age = (datetime.now(timezone.utc) - reset_doc["createdAt"].replace(tzinfo=timezone.utc)).total_seconds()
    if age > 900:
        db.passwordResets.delete_one({"email": req.email})
        raise HTTPException(status_code=400, detail="OTP has expired.")
        
    if not verify_password(req.otp, reset_doc["otp"]):
        raise HTTPException(status_code=400, detail="Invalid OTP.")
        
    user = db.users.find_one({"email": req.email})
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
        
    db.users.update_one(
        {"_id": user["_id"]},
        {
            "$set": {"passwordHash": hash_password(req.newPassword)},
            "$inc": {"tokenVersion": 1}
        }
    )
    
    # Consume OTP
    db.passwordResets.delete_one({"email": req.email})
    
    return {"message": "Password reset successfully. You can now login."}

# ─── MFA ──────────────────────────────────────────────────────────────────────

@router.post("/mfa")
def verify_mfa(request: Request, response: Response, mfa_data: VerifyMfa, _rl=Depends(limiter.limit(10, 60))):
    user_id_str = request.cookies.get("pangaea_mfa_pending")
    if not user_id_str:
        raise HTTPException(status_code=400, detail="MFA session expired. Please sign in again.")
    user = db.users.find_one({"_id": ObjectId(user_id_str)})

    if not user or not user.get("totpEnabled"):
        raise HTTPException(status_code=400, detail="Invalid MFA request")
    if not user.get("isActive", True):
        raise HTTPException(status_code=403, detail="Account has been deactivated")

    totp = pyotp.TOTP(user["totpSecret"])
    if not totp.verify(mfa_data.code):
        raise HTTPException(status_code=401, detail="Invalid code")

    response.delete_cookie("pangaea_mfa_pending")
    result = create_session(user, response)
    ensure_login_attendance(user, source="mfa_login")
    return result

@router.post("/totp/setup")
def totp_setup(current_user=Depends(get_current_user)):
    if current_user.get("totpEnabled"):
        raise HTTPException(status_code=400, detail="Authenticator is already enabled")
    secret = generate_totp_secret()
    db.users.update_one({"_id": current_user["_id"]}, {"$set": {"totpSecret": secret}})
    uri = pyotp.totp.TOTP(secret).provisioning_uri(name=current_user["email"], issuer_name="Pangaea Pathways CRM")
    image = qrcode.make(uri)
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    qr_image = "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")
    return {"secret": secret, "uri": uri, "qrImage": qr_image}

@router.post("/totp/enable")
def totp_enable(data: VerifyEnableMfa, current_user=Depends(get_current_user)):
    user = db.users.find_one({"_id": current_user["_id"]}, {"totpSecret": 1})
    secret = user.get("totpSecret") if user else None
    if not secret:
        raise HTTPException(status_code=400, detail="MFA setup not initiated")
    totp = pyotp.TOTP(secret)
    if not totp.verify(data.code):
        raise HTTPException(status_code=400, detail="Invalid code")
    db.users.update_one({"_id": current_user["_id"]}, {"$set": {"totpEnabled": True}})
    return {"message": "MFA enabled successfully"}

@router.post("/totp/disable")
def totp_disable(current_user=Depends(get_current_user)):
    db.users.update_one({"_id": current_user["_id"]}, {"$set": {"totpEnabled": False, "totpSecret": None}})
    return {"message": "MFA disabled successfully"}

# ─── Session ──────────────────────────────────────────────────────────────────

@router.post("/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get("pangaea_session")
    if token:
        try:
            payload = decode_access_token(token)
            if payload and "sub" in payload:
                user_oid = ObjectId(payload["sub"])
                # Only the current session may revoke itself. A stale browser
                # must not invalidate a newer login from another device.
                active_session = _advance_session_version(
                    user_oid,
                    expected_version=payload.get("tokenVersion", 1),
                    return_before=True,
                )
                if active_session:
                    try:
                        auto_clock_out_user(user_oid, source="logout")
                    except Exception:
                        pass
        except Exception:
            pass
    response.delete_cookie("pangaea_session")
    return {"ok": True}

@router.get("/me")
def get_me(current_user=Depends(get_current_user)):
    # A valid cookie can restore a user session without hitting /login again.
    # Treat that as today's login too, so attendance is created after a new day.
    ensure_login_attendance(current_user, source="session_restore")
    # Match photo presence without returning the image payload from MongoDB.
    has_profile_photo = bool(db.users.find_one(
        {"_id": current_user["_id"], "profilePhoto": {"$exists": True, "$nin": [None, ""]}},
        {"_id": 1},
    ))
    return {
        "_id": str(current_user.get("_id", "")),
        "id": str(current_user.get("_id", "")),
        "email": current_user.get("email", ""),
        "name": current_user.get("name", ""),
        "role": current_user.get("role", ""),
        "systemRole": current_user.get("systemRole"),
        "accessRoleId": str(current_user["accessRoleId"]) if current_user.get("accessRoleId") else None,
        "accessRoleName": current_user.get("accessRoleName"),
        "permissions": current_user.get("permissions"),
        "country": current_user.get("country"),
        "branchId": str(current_user.get("assignedBranchId", current_user.get("branchId"))) if current_user.get("assignedBranchId", current_user.get("branchId")) else None,
        "totpEnabled": current_user.get("totpEnabled", False),
        "isActive": current_user.get("isActive", True),
        "hasProfilePhoto": has_profile_photo,
        "profilePhotoUpdatedAt": current_user.get("profilePhotoUpdatedAt"),
    }
