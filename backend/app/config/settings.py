"""Centralized configuration for HSO Trading API."""
from __future__ import annotations

import os
from pathlib import Path
from typing import List

from dotenv import load_dotenv

_HERE = Path(__file__).resolve()
_BACKEND_ROOT = _HERE.parents[2]
_ENV_FILE = _BACKEND_ROOT / ".env"
if _ENV_FILE.exists():
    load_dotenv(dotenv_path=_ENV_FILE)


def _bool_env(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _list_env(name: str, default: str = "") -> List[str]:
    raw = os.getenv(name, default) or ""
    return [item.strip() for item in raw.split(",") if item.strip()]


APP_NAME: str = os.getenv("APP_NAME", "HSO Trading API")
DEBUG: bool = _bool_env("DEBUG", True)
LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")

DATABASE_URL: str = os.getenv(
    "DATABASE_URL",
    f"sqlite:///{(_BACKEND_ROOT / 'hso_trading_local.db').as_posix()}",
)

# JWT configuration
_DEFAULT_DEV_SECRET = "dev_only_hsotrading_change_in_production_64_chars_minimum_secret"
_WEAK_SECRETS = {
    "",
    "change-me",
    "secret",
    "your-secret-key",
    "CHANGE_ME_GENERATE_64_CHAR_RANDOM_SECRET_FOR_STAGING_OR_PROD",
    _DEFAULT_DEV_SECRET,
}
JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY") or _DEFAULT_DEV_SECRET

if not DEBUG and (JWT_SECRET_KEY in _WEAK_SECRETS or len(JWT_SECRET_KEY) < 32):
    raise ValueError(
        "CRITICAL SECURITY ERROR: JWT_SECRET_KEY must be set to a secure random value (>= 32 chars) when DEBUG=false."
    )

JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
JWT_AUDIENCE: str = os.getenv("JWT_AUDIENCE", "hsotrading.api")
ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES") or "60")
REFRESH_TOKEN_EXPIRE_DAYS: int = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS") or "7")

# Mailer (info@hsotrading.com)
EMAIL_SENDER: str = os.getenv("EMAIL_SENDER", "HSO Trading <info@hsotrading.com>")
SMTP_HOST: str = os.getenv("SMTP_HOST", "smtp-mail.outlook.com")
SMTP_PORT: int = int(os.getenv("SMTP_PORT") or "587")
SMTP_USER: str = os.getenv("SMTP_USER", "info@hsotrading.com")
SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "")
SMTP_TLS: bool = _bool_env("SMTP_TLS", True)
SMTP_SSL: bool = _bool_env("SMTP_SSL", False)
SMTP_TIMEOUT_SECONDS: float = float(os.getenv("SMTP_TIMEOUT_SECONDS") or "15")

# Frontend / CORS / Cookies
FRONTEND_URL: str = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
CORS_ORIGINS: List[str] = _list_env(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,https://www.hsotrading.com",
)
ALLOWED_HOSTS: List[str] = _list_env(
    "ALLOWED_HOSTS",
    "localhost,127.0.0.1,testserver,www.hsotrading.com,hsotrading.com",
)

AUTH_COOKIES_ENABLED: bool = _bool_env("AUTH_COOKIES_ENABLED", True)
COOKIE_SECURE: bool = _bool_env("COOKIE_SECURE", not DEBUG)
COOKIE_SAMESITE: str = os.getenv("COOKIE_SAMESITE", "lax")
COOKIE_DOMAIN: str | None = os.getenv("COOKIE_DOMAIN") or None

# Rate limiting defaults
AUTH_RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("AUTH_RATE_LIMIT_WINDOW_SECONDS") or "300")
AUTH_RATE_LIMIT_MAX_ATTEMPTS: int = int(os.getenv("AUTH_RATE_LIMIT_MAX_ATTEMPTS") or "10")
SIGNUP_RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("SIGNUP_RATE_LIMIT_WINDOW_SECONDS") or "86400")
SIGNUP_RATE_LIMIT_MAX_ATTEMPTS: int = int(os.getenv("SIGNUP_RATE_LIMIT_MAX_ATTEMPTS") or "5")
RESEND_RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("RESEND_RATE_LIMIT_WINDOW_SECONDS") or "3600")
RESEND_RATE_LIMIT_MAX_ATTEMPTS: int = int(os.getenv("RESEND_RATE_LIMIT_MAX_ATTEMPTS") or "3")

# FuelTrack Integration & Anti-Saturation Pipeline (Zero hardcoded keys)
FUELTRACK_BASE_URL: str = os.getenv("FUELTRACK_BASE_URL", "").strip().rstrip("/")
FUELTRACK_API_KEY: str = os.getenv("FUELTRACK_API_KEY", "").strip()
FUELTRACK_CACHE_TTL_PRICES: int = int(os.getenv("FUELTRACK_CACHE_TTL_PRICES") or "60")
FUELTRACK_CACHE_TTL_NEWS: int = int(os.getenv("FUELTRACK_CACHE_TTL_NEWS") or "180")
FUELTRACK_CACHE_TTL_OHLCV: int = int(os.getenv("FUELTRACK_CACHE_TTL_OHLCV") or "300")
FUELTRACK_CACHE_TTL_PHYSICAL: int = int(os.getenv("FUELTRACK_CACHE_TTL_PHYSICAL") or "600")
FUELTRACK_STALE_TTL_SECONDS: int = int(os.getenv("FUELTRACK_STALE_TTL_SECONDS") or "1800")
FUELTRACK_BG_REFRESH_SECONDS: int = int(os.getenv("FUELTRACK_BG_REFRESH_SECONDS") or "60")
FUELTRACK_UPSTREAM_MAX_RPS: float = float(os.getenv("FUELTRACK_UPSTREAM_MAX_RPS") or "4")
FUELTRACK_CIRCUIT_FAIL_THRESHOLD: int = int(os.getenv("FUELTRACK_CIRCUIT_FAIL_THRESHOLD") or "3")
FUELTRACK_CIRCUIT_OPEN_SECONDS: int = int(os.getenv("FUELTRACK_CIRCUIT_OPEN_SECONDS") or "30")
MARKET_RATE_LIMIT_PER_MIN: int = int(os.getenv("MARKET_RATE_LIMIT_PER_MIN") or "120")
FUELTRACK_ENABLE_BG_POLLER: bool = _bool_env("FUELTRACK_ENABLE_BG_POLLER", True)

# Odoo 19 Bridge & KYC Gates G0-G7 (Zero hardcoded secrets)
ODOO_URL: str = os.getenv("ODOO_URL", "").strip().rstrip("/")
ODOO_DB: str = os.getenv("ODOO_DB", "").strip()
ODOO_API_KEY: str = os.getenv("ODOO_API_KEY", "").strip()
ODOO_BRIDGE_HMAC_SECRET: str = os.getenv("ODOO_BRIDGE_HMAC_SECRET", "").strip()
ODOO_KYC_WEBHOOK_SECRET: str = os.getenv("ODOO_KYC_WEBHOOK_SECRET", "").strip()
ODOO_SYNC_ENABLED: bool = _bool_env("ODOO_SYNC_ENABLED", False)
DESK_EXECUTION_MODE: str = os.getenv("DESK_EXECUTION_MODE", "SIMULATED").strip().upper() or "SIMULATED"
