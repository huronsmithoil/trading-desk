"""Strict Pydantic v2 schemas for HSO Trading Auth (zero external email-validator dep)."""
from __future__ import annotations

import re
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, model_validator

_EMAIL_RE = re.compile(
    r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$"
)
_URL_RE = re.compile(
    r"^(https?://)?[\w.-]+(?:\.[\w.-]+)+[\w\-._~:/?#\[\]@!$&'()*+,;=.]*$"
)


def _validate_email(value: str) -> str:
    if not isinstance(value, str):
        raise ValueError("Invalid email address.")
    if "\r" in value or "\n" in value:
        raise ValueError("Invalid email address.")
    cleaned = value.strip().lower()
    if len(cleaned) < 5 or len(cleaned) > 255 or not _EMAIL_RE.match(cleaned):
        raise ValueError("Invalid email address format.")
    return cleaned


def _validate_strong_password(value: str) -> str:
    if not isinstance(value, str):
        raise ValueError("Password must be a string.")
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(value.encode("utf-8")) > 72:
        raise ValueError("Password must not exceed 72 bytes.")
    if not re.search(r"[A-Z]", value):
        raise ValueError("Password must include at least one uppercase letter.")
    if not re.search(r"[a-z]", value):
        raise ValueError("Password must include at least one lowercase letter.")
    if not re.search(r"\d", value):
        raise ValueError("Password must include at least one number.")
    return value


ValidatedEmail = Annotated[str, AfterValidator(_validate_email)]
StrongPassword = Annotated[str, AfterValidator(_validate_strong_password)]


class PublicSignupRequest(BaseModel):
    """Public self-registration payload (Natural Person or Business)."""

    account_type: Literal["business", "natural"] = "natural"
    email: ValidatedEmail
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    company: str | None = Field(default=None, max_length=255)
    country: str = Field(min_length=1, max_length=100)
    phone: str = Field(min_length=4, max_length=50)
    website: str | None = Field(default=None, max_length=255)
    employee_count: str | None = Field(default=None, max_length=50)

    @model_validator(mode="before")
    @classmethod
    def normalize_account_fields(cls, values):
        if not isinstance(values, dict):
            return values
        account_type = values.get("account_type") or "natural"
        if account_type == "natural":
            values["company"] = None
            values["website"] = None
            values["employee_count"] = None
            return values

        for field_name in ("company", "employee_count"):
            val = values.get(field_name)
            if not isinstance(val, str) or not val.strip():
                raise ValueError(f"{field_name} is required for business accounts.")

        website = values.get("website")
        if not isinstance(website, str) or not website.strip():
            raise ValueError("website is required for business accounts.")
        cleaned_site = website.strip()
        if not _URL_RE.match(cleaned_site):
            raise ValueError("Invalid URL format for website.")
        if not cleaned_site.startswith(("http://", "https://")):
            cleaned_site = "https://" + cleaned_site
        values["website"] = cleaned_site
        return values


class SignupResponse(BaseModel):
    id: int
    email: str
    activation_required: bool = True
    email_dispatched: bool = False
    dev_activation_url: str | None = None


class ActivationInfoResponse(BaseModel):
    email: str
    first_name: str | None = None
    last_name: str | None = None
    company: str | None = None
    account_type: str


class ActivationCompleteRequest(BaseModel):
    password: StrongPassword


class ResendActivationRequest(BaseModel):
    email: ValidatedEmail


class LoginRequest(BaseModel):
    email: ValidatedEmail
    password: str = Field(min_length=1, max_length=72)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    refresh_token: str | None = None
    user: dict | None = None


class RefreshRequest(BaseModel):
    refresh_token: str | None = None


class LogoutRequest(BaseModel):
    refresh_token: str | None = None
    active_seconds: int | None = None


class SessionPingRequest(BaseModel):
    refresh_token: str | None = None


class SessionCheckResponse(BaseModel):
    authenticated: bool
    user: dict | None = None


class ProfileResponse(BaseModel):
    id: int
    email: str
    role: str
    is_superadmin: bool
    first_name: str | None = None
    last_name: str | None = None
    phone: str | None = None
    company: str | None = None
    country: str | None = None
    website: str | None = None
    employee_count: str | None = None
    account_type: str
    kyc_status: str
    kyc_gate: str = "G0"
    observer_mode: bool = True
    odoo_partner_id: str | None = None
    odoo_lead_id: str | None = None
    is_active: bool


class KycGateWebhookPayload(BaseModel):
    """Payload firmado HMAC enviado por Odoo hso_kyc_gates al cambiar o revocar una compuerta."""

    event_id: str
    partner_id: int
    company_id: int = 1
    previous_gate: str = "G0"
    kyc_gate: str
    is_desk_enabled: bool = False
    revoked_reason: str | None = None
    timestamp_utc: str | None = None


class ForgotPasswordRequest(BaseModel):
    email: ValidatedEmail


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    email: ValidatedEmail
    password: StrongPassword


class KycSubmitRequest(BaseModel):
    document_type: Literal["dni", "passport", "license"] = "dni"
    document_number: str | None = Field(default=None, max_length=64)
    full_name: str | None = Field(default=None, max_length=160)
    front_filename: str = Field(min_length=1, max_length=180)
    front_image_base64: str = Field(min_length=16, max_length=8_000_000)
    back_filename: str | None = Field(default=None, max_length=180)
    back_image_base64: str | None = Field(default=None, max_length=8_000_000)


class KycSubmitResponse(BaseModel):
    ok: bool = True
    submission_id: int
    kyc_status: str
    kyc_gate: str = "G0"
    document_type: str
    front_sha256: str
    back_sha256: str | None = None
    submitted_at: str
    odoo_synced: bool = False
    odoo_partner_id: str | None = None
    odoo_attachment_ids: list[int] = Field(default_factory=list)


class KycStatusResponse(BaseModel):
    kyc_status: str
    kyc_gate: str = "G0"
    observer_mode: bool = True
    odoo_partner_id: str | None = None
    has_submission: bool
    document_type: str | None = None
    document_number: str | None = None
    full_name: str | None = None
    front_filename: str | None = None
    back_filename: str | None = None
    front_sha256: str | None = None
    back_sha256: str | None = None
    submitted_at: str | None = None
