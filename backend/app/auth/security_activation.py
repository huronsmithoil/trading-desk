"""Activation & HMAC verification token helpers."""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

ACTIVATION_TOKEN_BYTES = 32
ACTIVATION_TTL_HOURS = 48


def gen_raw_token() -> str:
    """Generate a cryptographically random URL-safe token."""
    return secrets.token_urlsafe(ACTIVATION_TOKEN_BYTES)


def hash_token(raw: str) -> str:
    """Return SHA-256 hex digest of a raw activation or reset token."""
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def exp_at(hours: int = ACTIVATION_TTL_HOURS) -> datetime:
    """Return UTC expiration datetime for an activation token."""
    return datetime.now(timezone.utc) + timedelta(hours=hours)


def verify_hmac_signature(secret: str, body_bytes: bytes, signature: str) -> bool:
    """Constant-time HMAC-SHA256 signature verification."""
    mac = hmac.new(secret.encode("utf-8"), body_bytes, hashlib.sha256).hexdigest()
    try:
        return hmac.compare_digest(mac, signature)
    except Exception:
        return False
