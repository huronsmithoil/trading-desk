"""Native bcrypt password hashing with constant-time anti-enumeration support."""
from __future__ import annotations

import bcrypt


def hash_password(raw: str) -> str:
    """Hash a plaintext password using bcrypt (UTF-8, max 72 bytes)."""
    raw_bytes = raw.encode("utf-8")
    if len(raw_bytes) > 72:
        raise ValueError("Password exceeds bcrypt 72-byte limit.")
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(raw_bytes, salt).decode("utf-8")


def verify_password(raw: str, hashed: str) -> bool:
    """Verify plaintext password against stored bcrypt hash safely."""
    if not raw or not hashed:
        return False
    raw_bytes = raw.encode("utf-8")
    if len(raw_bytes) > 72:
        return False
    try:
        return bcrypt.checkpw(raw_bytes, hashed.encode("utf-8"))
    except Exception:
        return False


# Precomputed valid bcrypt hash used to equalize timing when an email does not exist.
DUMMY_BCRYPT_HASH: str = hash_password("HSOTrading!DummyTimingGuard2026")
