"""Authentication, registration, email activation (info@hsotrading.com), and session router."""
from __future__ import annotations

import base64
import hashlib
import logging
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.auth.auth_schemas import (
    ActivationCompleteRequest,
    ActivationInfoResponse,
    ForgotPasswordRequest,
    KycStatusResponse,
    KycSubmitRequest,
    KycSubmitResponse,
    LoginRequest,
    LogoutRequest,
    ProfileResponse,
    PublicSignupRequest,
    RefreshRequest,
    ResendActivationRequest,
    ResetPasswordRequest,
    SessionCheckResponse,
    SessionPingRequest,
    SignupResponse,
    TokenResponse,
)
from app.auth.rate_limit import check_rate_limit
from app.auth.security_activation import exp_at, gen_raw_token, hash_token
from app.auth.security_jwt import (
    create_access_token,
    decode_access_token,
    generate_refresh_token,
    hash_refresh_token,
    refresh_expiry,
)
from app.auth.security_passwords import DUMMY_BCRYPT_HASH, hash_password, verify_password
from app.config import settings
from app.db.database import get_db
from app.db.models import ActivationToken, KycSubmission, PasswordResetToken, SessionToken, User
from app.services.mailer import HSOTradingMailer, get_mailer

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger("app.auth")


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _client_ip(request: Request | None) -> str:
    if request and request.client and request.client.host:
        return request.client.host
    return "unknown"


def _set_auth_cookies(response: Response, access_token: str, refresh_token: str | None) -> None:
    if not settings.AUTH_COOKIES_ENABLED:
        return

    csrf_token = secrets.token_urlsafe(32)
    response.headers["X-CSRF-Token"] = csrf_token
    samesite_val = settings.COOKIE_SAMESITE.lower()
    if samesite_val not in ("lax", "strict", "none"):
        samesite_val = "lax"

    access_max_age = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    refresh_max_age = int((refresh_expiry() - datetime.now(timezone.utc)).total_seconds())

    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=samesite_val,  # type: ignore[arg-type]
        domain=settings.COOKIE_DOMAIN,
        path="/",
        max_age=access_max_age,
    )
    if refresh_token:
        response.set_cookie(
            key="refresh_token",
            value=refresh_token,
            httponly=True,
            secure=settings.COOKIE_SECURE,
            samesite=samesite_val,  # type: ignore[arg-type]
            domain=settings.COOKIE_DOMAIN,
            path="/",
            max_age=refresh_max_age,
        )
    response.set_cookie(
        key="csrf_token",
        value=csrf_token,
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=samesite_val,  # type: ignore[arg-type]
        domain=settings.COOKIE_DOMAIN,
        path="/",
        max_age=refresh_max_age,
    )
    # Lightweight presence flag read by the Odoo 19 public header to switch LOG IN -> Dashboard in 0ms
    response.set_cookie(
        key="hso_logged_in",
        value="1",
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=samesite_val,  # type: ignore[arg-type]
        domain=settings.COOKIE_DOMAIN,
        path="/",
        max_age=refresh_max_age,
    )


def _clear_auth_cookies(response: Response) -> None:
    for cookie_name in ("access_token", "refresh_token", "csrf_token", "hso_logged_in"):
        response.delete_cookie(cookie_name, path="/", domain=settings.COOKIE_DOMAIN)


def _extract_bearer_or_cookie_token(request: Request) -> str | None:
    auth_header = request.headers.get("Authorization") or ""
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    cookie_tok = request.cookies.get("access_token")
    return cookie_tok.strip() if cookie_tok else None


def _get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = _extract_bearer_or_cookie_token(request)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    try:
        claims = decode_access_token(token)
        user_id = int(claims["sub"])
    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive or not found")
    return user


def _serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "is_superadmin": user.is_superadmin,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "phone": user.phone,
        "company": user.company,
        "country": user.country,
        "website": user.website,
        "employee_count": user.employee_count,
        "account_type": user.account_type,
        "kyc_status": user.kyc_status,
        "is_active": user.is_active,
    }


def _issue_session_tokens(db: Session, user: User, request: Request, response: Response) -> TokenResponse:
    raw_refresh, refresh_digest = generate_refresh_token()
    session_row = SessionToken(
        user_id=user.id,
        token_hash=refresh_digest,
        user_agent=(request.headers.get("user-agent") or "")[:255] or None,
        ip=_client_ip(request)[:64],
        expires_at=refresh_expiry(),
        last_seen_at=datetime.now(timezone.utc),
    )
    db.add(session_row)
    db.commit()
    db.refresh(session_row)

    access_token = create_access_token(
        subject=str(user.id),
        sid=str(session_row.id),
        role=user.role,
        is_superadmin=user.is_superadmin,
        kyc_status=user.kyc_status,
    )
    _set_auth_cookies(response, access_token, raw_refresh)
    return TokenResponse(access_token=access_token, refresh_token=raw_refresh, user=_serialize_user(user))


def _load_valid_activation_token(db: Session, raw_token: str) -> tuple[ActivationToken, User]:
    token_digest = hash_token(raw_token)
    token_row = (
        db.query(ActivationToken)
        .filter(
            ActivationToken.token_hash == token_digest,
            ActivationToken.revoked.is_(False),
            ActivationToken.used_at.is_(None),
        )
        .first()
    )
    if not token_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invalid or already used activation token")

    now = datetime.now(timezone.utc)
    expires_at = _ensure_utc(token_row.expires_at)
    if not expires_at or expires_at < now:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Activation token expired")

    user = db.query(User).filter(User.id == token_row.user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return token_row, user


@router.post("/signup", response_model=SignupResponse, status_code=status.HTTP_201_CREATED)
def public_signup(
    body: PublicSignupRequest,
    request: Request,
    db: Session = Depends(get_db),
    mailer: HSOTradingMailer = Depends(get_mailer),
) -> SignupResponse:
    """Register an inactive user and send verification email from info@hsotrading.com."""
    ip = _client_ip(request)
    if not check_rate_limit(
        f"signup:{ip}", settings.SIGNUP_RATE_LIMIT_MAX_ATTEMPTS, settings.SIGNUP_RATE_LIMIT_WINDOW_SECONDS
    ):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="ERR_IP_RATE_LIMIT")

    existing = db.query(User).filter(User.email == body.email).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This email address is already registered.")

    user = User(
        email=body.email,
        password_hash=hash_password(secrets.token_urlsafe(32)),
        role="user",
        is_superadmin=False,
        kyc_status="UNVERIFIED",
        is_active=False,
        first_name=body.first_name.strip(),
        last_name=body.last_name.strip(),
        company=body.company.strip() if body.company else None,
        country=body.country.strip(),
        phone=body.phone.strip(),
        website=body.website.strip() if body.website else None,
        employee_count=body.employee_count.strip() if body.employee_count else None,
        account_type=body.account_type,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    raw_token = gen_raw_token()
    expires_at = exp_at()
    db.add(
        ActivationToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=expires_at,
            revoked=False,
        )
    )
    db.commit()

    activation_url = f"{settings.FRONTEND_URL}/activate?t={raw_token}"
    display_name = user.first_name or user.email.split("@")[0]
    mail_result = mailer.send_activation_email(
        to_email=user.email,
        user_name=display_name,
        activation_url=activation_url,
        expires_at=expires_at,
    )

    return SignupResponse(
        id=user.id,
        email=user.email,
        activation_required=True,
        email_dispatched=bool(mail_result.get("sent")),
        dev_activation_url=activation_url if (settings.DEBUG and mail_result.get("dev_captured")) else None,
    )


@router.get("/activation", response_model=ActivationInfoResponse)
def activation_details(t: str = Query(..., min_length=16), db: Session = Depends(get_db)) -> ActivationInfoResponse:
    """Validate activation token and return non-sensitive account details."""
    _, user = _load_valid_activation_token(db, t)
    return ActivationInfoResponse(
        email=user.email,
        first_name=user.first_name,
        last_name=user.last_name,
        company=user.company,
        account_type=user.account_type,
    )


@router.post("/activation")
def complete_activation(
    body: ActivationCompleteRequest,
    request: Request,
    response: Response,
    t: str = Query(..., min_length=16),
    db: Session = Depends(get_db),
) -> dict:
    """Activate user account, set bcrypt password, mark token used, and open authenticated session."""
    token_row, user = _load_valid_activation_token(db, t)
    user.password_hash = hash_password(body.password)
    user.is_active = True
    token_row.used_at = datetime.now(timezone.utc)
    db.add(user)
    db.add(token_row)
    db.commit()

    session_tokens = _issue_session_tokens(db, user, request, response)
    return {
        "ok": True,
        "access_token": session_tokens.access_token,
        "refresh_token": session_tokens.refresh_token,
        "user": session_tokens.user,
    }


@router.post("/activation/resend")
def resend_activation(
    body: ResendActivationRequest,
    request: Request,
    db: Session = Depends(get_db),
    mailer: HSOTradingMailer = Depends(get_mailer),
) -> dict:
    """Revoke prior activation tokens and resend verification email via info@hsotrading.com."""
    ip = _client_ip(request)
    if not check_rate_limit(
        f"resend:{ip}:{body.email}",
        settings.RESEND_RATE_LIMIT_MAX_ATTEMPTS,
        settings.RESEND_RATE_LIMIT_WINDOW_SECONDS,
    ):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many activation resend attempts.")

    neutral_msg = {
        "ok": True,
        "message": "If an inactive account exists for that email, a new verification link has been sent from info@hsotrading.com.",
    }
    user = db.query(User).filter(User.email == body.email).first()
    if not user or user.is_active:
        return neutral_msg

    # Invalidate any outstanding unused activation tokens for this user
    db.query(ActivationToken).filter(
        ActivationToken.user_id == user.id,
        ActivationToken.used_at.is_(None),
        ActivationToken.revoked.is_(False),
    ).update({"revoked": True}, synchronize_session=False)

    raw_token = gen_raw_token()
    expires_at = exp_at()
    db.add(
        ActivationToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=expires_at,
            revoked=False,
        )
    )
    db.commit()

    activation_url = f"{settings.FRONTEND_URL}/activate?t={raw_token}"
    mailer.send_activation_email(
        to_email=user.email,
        user_name=user.first_name or user.email.split("@")[0],
        activation_url=activation_url,
        expires_at=expires_at,
    )
    return neutral_msg


@router.post("/login", response_model=TokenResponse)
def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Authenticate active user with timing-safe verification and 7-day refresh session."""
    ip = _client_ip(request)
    if not check_rate_limit(
        f"login:{body.email}:{ip}", settings.AUTH_RATE_LIMIT_MAX_ATTEMPTS, settings.AUTH_RATE_LIMIT_WINDOW_SECONDS
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Try again later.",
        )

    user = db.query(User).filter(User.email == body.email).first()
    if not user:
        # Equalize bcrypt latency to mitigate timing-based user enumeration
        verify_password(body.password, DUMMY_BCRYPT_HASH)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    if not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="ACCOUNT_NOT_ACTIVATED",
        )

    return _issue_session_tokens(db, user, request, response)


@router.post("/refresh", response_model=TokenResponse)
def refresh_session(
    request: Request,
    response: Response,
    body: RefreshRequest | None = None,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Rotate refresh token atomically and issue a fresh JWT access token."""
    raw_refresh = (body.refresh_token if body and body.refresh_token else None) or request.cookies.get("refresh_token")
    if not raw_refresh:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing refresh token")

    digest = hash_refresh_token(raw_refresh)
    session_row = db.query(SessionToken).filter(SessionToken.token_hash == digest).first()
    now = datetime.now(timezone.utc)
    if not session_row or session_row.revoked_at is not None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    exp = _ensure_utc(session_row.expires_at)
    if not exp or exp < now:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired")

    user = db.query(User).filter(User.id == session_row.user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive")

    session_row.revoked_at = now
    session_row.revoke_reason = "rotated"
    db.add(session_row)
    db.commit()

    return _issue_session_tokens(db, user, request, response)


@router.get("/session-check", response_model=SessionCheckResponse)
def session_check(request: Request, db: Session = Depends(get_db)) -> SessionCheckResponse:
    """Lightweight endpoint queried by hsotrading.com header to sync LOG IN vs Dashboard state."""
    token = _extract_bearer_or_cookie_token(request)
    if not token:
        return SessionCheckResponse(authenticated=False, user=None)

    try:
        claims = decode_access_token(token)
        user_id = int(claims["sub"])
    except (jwt.InvalidTokenError, KeyError, ValueError):
        return SessionCheckResponse(authenticated=False, user=None)

    user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    if not user:
        return SessionCheckResponse(authenticated=False, user=None)
    return SessionCheckResponse(authenticated=True, user=_serialize_user(user))


@router.post("/ping")
def ping(
    request: Request,
    body: SessionPingRequest | None = None,
    user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Update last_seen_at for active user session."""
    raw_refresh = (body.refresh_token if body and body.refresh_token else None) or request.cookies.get("refresh_token")
    target = None
    if raw_refresh:
        target = (
            db.query(SessionToken)
            .filter(SessionToken.token_hash == hash_refresh_token(raw_refresh), SessionToken.revoked_at.is_(None))
            .first()
        )
    if target is None:
        target = (
            db.query(SessionToken)
            .filter(SessionToken.user_id == user.id, SessionToken.revoked_at.is_(None))
            .order_by(SessionToken.id.desc())
            .first()
        )
    if target is not None:
        target.last_seen_at = datetime.now(timezone.utc)
        db.add(target)
        db.commit()
        return {"success": True, "session_id": target.id}
    return {"success": False}


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    body: LogoutRequest | None = None,
    db: Session = Depends(get_db),
) -> dict:
    """Revoke refresh session and clear authentication cookies including hso_logged_in."""
    raw_refresh = (body.refresh_token if body and body.refresh_token else None) or request.cookies.get("refresh_token")
    if raw_refresh:
        session_row = (
            db.query(SessionToken)
            .filter(SessionToken.token_hash == hash_refresh_token(raw_refresh), SessionToken.revoked_at.is_(None))
            .first()
        )
        if session_row:
            session_row.revoked_at = datetime.now(timezone.utc)
            session_row.revoke_reason = "user_logout"
            if body and body.active_seconds and body.active_seconds > 0:
                session_row.active_seconds = body.active_seconds
            db.add(session_row)
            db.commit()

    _clear_auth_cookies(response)
    return {"ok": True}


@router.get("/profile", response_model=ProfileResponse)
def get_profile(user: User = Depends(_get_current_user)) -> ProfileResponse:
    """Return authenticated user profile."""
    return ProfileResponse(
        id=user.id,
        email=user.email,
        role=user.role,
        is_superadmin=user.is_superadmin,
        first_name=user.first_name,
        last_name=user.last_name,
        phone=user.phone,
        company=user.company,
        country=user.country,
        website=user.website,
        employee_count=user.employee_count,
        account_type=user.account_type,
        kyc_status=user.kyc_status,
        is_active=user.is_active,
    )


@router.post("/forgot-password")
def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    mailer: HSOTradingMailer = Depends(get_mailer),
) -> dict:
    """Generate a 1h SHA-256 reset token and email it from info@hsotrading.com without leaking existence."""
    ip = _client_ip(request)
    if not check_rate_limit(
        f"forgot:{ip}:{body.email}", settings.RESEND_RATE_LIMIT_MAX_ATTEMPTS, settings.RESEND_RATE_LIMIT_WINDOW_SECONDS
    ):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many password reset requests.")

    neutral_response = {
        "success": True,
        "message": "If an account with that email exists, a password reset link has been sent from info@hsotrading.com.",
    }
    user = db.query(User).filter(User.email == body.email).first()
    if not user:
        return neutral_response

    raw_token = gen_raw_token()
    expires_at = exp_at(hours=1)
    db.add(
        PasswordResetToken(
            email=user.email,
            token_hash=hash_token(raw_token),
            expires_at=expires_at,
            used=False,
        )
    )
    db.commit()

    reset_url = f"{settings.FRONTEND_URL}/reset-password?token={raw_token}&email={quote(user.email)}"
    mailer.send_password_reset_email(to_email=user.email, reset_url=reset_url, expires_at=expires_at)
    return neutral_response


@router.post("/reset-password")
def reset_password(body: ResetPasswordRequest, db: Session = Depends(get_db)) -> dict:
    """Verify SHA-256 reset token, update password hash, and revoke all active sessions."""
    token_digest = hash_token(body.token)
    reset_row = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.token_hash == token_digest,
            PasswordResetToken.email == body.email,
        )
        .first()
    )
    if not reset_row:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token.")

    now = datetime.now(timezone.utc)
    exp = _ensure_utc(reset_row.expires_at)
    if not exp or exp < now or reset_row.used:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token.")

    user = db.query(User).filter(User.email == body.email).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not found.")

    user.password_hash = hash_password(body.password)
    user.is_active = True
    reset_row.used = True
    db.add(user)
    db.add(reset_row)

    # Revoke all active refresh sessions upon password reset
    db.query(SessionToken).filter(
        SessionToken.user_id == user.id,
        SessionToken.revoked_at.is_(None),
    ).update({"revoked_at": now, "revoke_reason": "password_reset"}, synchronize_session=False)

    db.commit()
    return {"success": True, "message": "Your password has been successfully reset."}


_MAX_KYC_FILE_BYTES = 5 * 1024 * 1024


def _decode_and_verify_kyc_doc(raw_b64: str, filename: str) -> tuple[str, int, str, str]:
    """Validate Base64 document image/PDF magic bytes (JPEG/PNG/WEBP/PDF) and size <= 5MB."""
    payload = (raw_b64 or "").strip()
    if payload.startswith("data:"):
        _, _, payload = payload.partition(",")
    try:
        raw_bytes = base64.b64decode(payload, validate=True)
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Archivo codificado inválido.")

    size = len(raw_bytes)
    if size < 16 or size > _MAX_KYC_FILE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El documento debe pesar entre 16 bytes y 5 MB.",
        )

    if raw_bytes.startswith(b"\xff\xd8\xff"):
        mime = "image/jpeg"
    elif raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        mime = "image/png"
    elif len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        mime = "image/webp"
    elif raw_bytes.startswith(b"%PDF-"):
        mime = "application/pdf"
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Formato no permitido. Usa únicamente JPG, PNG, WEBP o PDF.",
        )

    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", Path(filename or "document").name)[:120] or "document"
    digest = hashlib.sha256(raw_bytes).hexdigest()
    return safe_name, size, mime, digest


@router.post("/kyc/submit", response_model=KycSubmitResponse)
def submit_kyc_express(
    body: KycSubmitRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(_get_current_user),
) -> KycSubmitResponse:
    """Receive validated front/back KYC documents, record SHA-256 hashes, and update status."""
    ip = _client_ip(request)
    if not check_rate_limit(f"kyc:{user.id}:{ip}", max_attempts=10, window_seconds=300):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many KYC attempts. Retry later.")

    if body.document_type in ("dni", "license") and not (body.back_image_base64 and body.back_filename):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Se requieren ambas caras (anverso y reverso) para Cédula/DNI o Licencia.",
        )

    f_name, f_size, f_mime, f_sha = _decode_and_verify_kyc_doc(body.front_image_base64, body.front_filename)
    b_name = b_mime = b_sha = None
    b_size = None
    if body.back_image_base64:
        b_name, b_size, b_mime, b_sha = _decode_and_verify_kyc_doc(
            body.back_image_base64, body.back_filename or "back_doc"
        )

    submission = KycSubmission(
        user_id=user.id,
        document_type=body.document_type,
        document_number=(body.document_number or "").strip() or None,
        full_name=(body.full_name or "").strip() or None,
        front_filename=f_name,
        front_mime=f_mime,
        front_size_bytes=f_size,
        front_sha256=f_sha,
        back_filename=b_name,
        back_mime=b_mime,
        back_size_bytes=b_size,
        back_sha256=b_sha,
        status="PENDING_REVIEW",
    )
    user.kyc_status = "PENDING_REVIEW"
    db.add(submission)
    db.add(user)
    db.commit()
    db.refresh(submission)

    submitted_iso = (
        submission.created_at.isoformat()
        if submission.created_at
        else datetime.now(timezone.utc).isoformat()
    )
    return KycSubmitResponse(
        ok=True,
        submission_id=submission.id,
        kyc_status=user.kyc_status,
        document_type=submission.document_type,
        front_sha256=submission.front_sha256,
        back_sha256=submission.back_sha256,
        submitted_at=submitted_iso,
    )


@router.get("/kyc/status", response_model=KycStatusResponse)
def get_kyc_status(
    db: Session = Depends(get_db),
    user: User = Depends(_get_current_user),
) -> KycStatusResponse:
    """Return latest KYC submission audit metadata for the authenticated user."""
    latest = (
        db.query(KycSubmission)
        .filter(KycSubmission.user_id == user.id)
        .order_by(KycSubmission.id.desc())
        .first()
    )
    if not latest:
        return KycStatusResponse(kyc_status=user.kyc_status, has_submission=False)

    return KycStatusResponse(
        kyc_status=user.kyc_status,
        has_submission=True,
        document_type=latest.document_type,
        document_number=latest.document_number,
        full_name=latest.full_name,
        front_filename=latest.front_filename,
        back_filename=latest.back_filename,
        front_sha256=latest.front_sha256,
        back_sha256=latest.back_sha256,
        submitted_at=latest.created_at.isoformat() if latest.created_at else None,
    )
