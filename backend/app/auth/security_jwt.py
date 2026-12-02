"""JWT access token & HMAC-SHA256 refresh token utilities."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple

import jwt

from app.config import settings


def create_access_token(
    subject: str,
    sid: Optional[str] = None,
    expires_minutes: Optional[int] = None,
    role: Optional[str] = None,
    is_superadmin: Optional[bool] = None,
    kyc_status: Optional[str] = None,
) -> str:
    """Create a signed JWT access token scoped to HSO Trading audience."""
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=expires_minutes or settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    payload: dict = {
        "sub": subject,
        "exp": expire,
        "iat": datetime.now(timezone.utc),
        "jti": uuid.uuid4().hex,
        "aud": settings.JWT_AUDIENCE,
    }
    if sid:
        payload["sid"] = sid
    if role:
        payload["role"] = role
    if is_superadmin is not None:
        payload["is_superadmin"] = bool(is_superadmin)
    if kyc_status:
        payload["kyc_status"] = kyc_status
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT access token including audience verification."""
    return jwt.decode(
        token,
        settings.JWT_SECRET_KEY,
        algorithms=[settings.JWT_ALGORITHM],
        audience=settings.JWT_AUDIENCE,
    )


def _hmac_sha256(data: str, key: str) -> str:
    return hmac.new(key.encode("utf-8"), data.encode("utf-8"), hashlib.sha256).hexdigest()


def generate_refresh_token() -> Tuple[str, str]:
    """Generate a high-entropy refresh token and its HMAC-SHA256 digest."""
    raw = secrets.token_urlsafe(48)
    return raw, _hmac_sha256(raw, settings.JWT_SECRET_KEY)


def hash_refresh_token(raw: str) -> str:
    """Compute HMAC-SHA256 digest for refresh token lookup."""
    return _hmac_sha256(raw, settings.JWT_SECRET_KEY)


def refresh_expiry(days: Optional[int] = None) -> datetime:
    """Compute UTC expiration timestamp for refresh sessions (default 7 days)."""
    ttl_days = settings.REFRESH_TOKEN_EXPIRE_DAYS if days is None else days
    return datetime.now(timezone.utc) + timedelta(days=ttl_days)
