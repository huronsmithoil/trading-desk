"""FastAPI router for Odoo 19 CRM Commercial Inquiries, Helpdesk Support Tickets, and Dashboard Feedback."""
from __future__ import annotations

import logging
import re
from typing import Literal, Optional

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.auth.auth_router import _extract_bearer_or_cookie_token, _get_current_user
from app.auth.rate_limit import check_rate_limit
from app.auth.security_jwt import decode_access_token
from app.config import settings
from app.db.database import get_db
from app.db.models import SessionToken, User
from app.services.notification_service import create_in_app_notification
from app.integrations.odoo_bridge import (
    create_odoo_crm_inquiry,
    create_odoo_support_ticket,
    is_odoo_configured,
    list_odoo_user_tickets,
)

logger = logging.getLogger("app.api.support_crm")
router = APIRouter(tags=["CRM & Support"])

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _client_ip(request: Request) -> str:
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _enforce_form_rate_limit(request: Request, bucket: str, max_attempts: int = 12, window_seconds: int = 300) -> None:
    ip = _client_ip(request)
    if not check_rate_limit(f"odoo_form:{bucket}:{ip}", max_attempts=max_attempts, window_seconds=window_seconds):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many submissions. Please wait a few minutes before trying again.",
            headers={"Retry-After": "60"},
        )


def _get_optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    """Returns the authenticated User when a valid Bearer/cookie session is present, else None."""
    token = _extract_bearer_or_cookie_token(request)
    if not token:
        return None
    try:
        claims = decode_access_token(token)
        uid = int(claims["sub"])
        sid = claims.get("sid")
    except (jwt.InvalidTokenError, KeyError, ValueError):
        return None

    if sid is not None and str(sid).isdigit():
        sess = db.query(SessionToken).filter(SessionToken.id == int(sid)).first()
        if sess is not None and sess.revoked_at is not None:
            return None

    user = db.query(User).filter(User.id == uid, User.is_active.is_(True)).first()
    if not user or user.kyc_gate == "G7":
        return None
    return user


class CrmContactRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=180)
    company: Optional[str] = Field(default=None, max_length=160)
    phone: Optional[str] = Field(default=None, max_length=40)
    counterparty_role: Literal["buyer", "seller", "both", "broker"] = "buyer"
    subject: str = Field(..., min_length=3, max_length=160)
    message: str = Field(..., min_length=5, max_length=3000)
    context_url: Optional[str] = Field(default=None, max_length=250)

    @field_validator("email")
    @classmethod
    def _validate_email(cls, v: str) -> str:
        clean = v.strip().lower()
        if "\r" in clean or "\n" in clean or not _EMAIL_RE.match(clean):
            raise ValueError("Invalid email address.")
        return clean


class CrmContactResponse(BaseModel):
    ok: bool = True
    lead_id: int
    partner_id: int
    message: str


class SupportTicketCreateRequest(BaseModel):
    subject: str = Field(..., min_length=3, max_length=160)
    category: Literal["question", "technical", "complaint", "kyc", "feedback"] = "question"
    priority: Literal["0", "1", "2", "3"] = "1"
    message: str = Field(..., min_length=5, max_length=4000)
    context_url: Optional[str] = Field(default=None, max_length=250)
    phone: Optional[str] = Field(default=None, max_length=40)
    company: Optional[str] = Field(default=None, max_length=160)


class SupportTicketOut(BaseModel):
    ticket_id: int
    ticket_ref: str
    name: str
    category: str
    stage: str
    team: str
    priority: str = "1"
    context_url: Optional[str] = None
    question_preview: Optional[str] = None
    created_at: str


class SupportTicketCreateResponse(BaseModel):
    ok: bool = True
    ticket_id: int
    ticket_ref: str
    stage: str
    team: str
    partner_id: int


class SupportTicketListResponse(BaseModel):
    odoo_connected: bool
    total: int
    items: list[SupportTicketOut]


class FeedbackSubmitRequest(BaseModel):
    feedback_type: Literal["suggestion", "question", "complaint"] = "suggestion"
    subject: str = Field(default="Dashboard Feedback", min_length=3, max_length=160)
    message: str = Field(..., min_length=3, max_length=3000)
    rating: Optional[int] = Field(default=None, ge=1, le=5)
    context_url: Optional[str] = Field(default=None, max_length=250)
    full_name: Optional[str] = Field(default=None, max_length=120)
    email: Optional[str] = Field(default=None, max_length=180)
    company: Optional[str] = Field(default=None, max_length=160)

    @field_validator("email")
    @classmethod
    def _validate_optional_email(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        clean = v.strip().lower()
        if "\r" in clean or "\n" in clean or not _EMAIL_RE.match(clean):
            raise ValueError("Invalid email address.")
        return clean


@router.post("/crm/contact", response_model=CrmContactResponse, status_code=status.HTTP_201_CREATED)
def submit_crm_contact(
    body: CrmContactRequest,
    request: Request,
    user: User | None = Depends(_get_optional_user),
    db: Session = Depends(get_db),
) -> CrmContactResponse:
    """Create a commercial lead in Odoo 19 CRM ('Trade Desk Form') without duplicating in Helpdesk."""
    _enforce_form_rate_limit(request, "crm_contact", max_attempts=10)
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="CRM service is temporarily unavailable.",
        )

    try:
        res = create_odoo_crm_inquiry(
            full_name=body.full_name,
            email=body.email,
            subject=body.subject,
            message=body.message,
            company=body.company or (user.company if user else None),
            phone=body.phone or (user.phone if user else None),
            counterparty_role=body.counterparty_role,
            context_url=body.context_url,
            existing_partner_id=user.odoo_partner_id if user else None,
        )
    except Exception as exc:
        logger.error("Failed to create Odoo CRM inquiry: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not register inquiry in HSO Trading CRM. Please retry shortly.",
        )

    if user and not user.odoo_partner_id and res.get("partner_id"):
        user.odoo_partner_id = str(res["partner_id"])
        db.add(user)
        db.commit()

    return CrmContactResponse(
        ok=True,
        lead_id=int(res["lead_id"]),
        partner_id=int(res["partner_id"]),
        message="Commercial inquiry registered with the HSO Trading Desk team.",
    )


@router.post("/support/tickets", response_model=SupportTicketCreateResponse, status_code=status.HTTP_201_CREATED)
def create_support_ticket(
    body: SupportTicketCreateRequest,
    request: Request,
    user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
) -> SupportTicketCreateResponse:
    """Create a structured Helpdesk ticket in Odoo 19 ('External Support') linked to the authenticated user."""
    _enforce_form_rate_limit(request, "support_ticket", max_attempts=15)
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Support service is temporarily unavailable.",
        )

    full_name = " ".join(p for p in [user.first_name, user.last_name] if p).strip() or user.email.split("@")[0]
    try:
        res = create_odoo_support_ticket(
            full_name=full_name,
            email=user.email,
            subject=body.subject,
            message=body.message,
            category=body.category,
            priority=body.priority,
            company=body.company or user.company,
            phone=body.phone or user.phone,
            context_url=body.context_url,
            existing_partner_id=user.odoo_partner_id,
            team_preference="external support",
        )
    except Exception as exc:
        logger.error("Failed to create Odoo Helpdesk ticket for %s: %s", user.email, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not create support ticket in HSO Trading Helpdesk.",
        )

    if not user.odoo_partner_id and res.get("partner_id"):
        user.odoo_partner_id = str(res["partner_id"])
        db.add(user)
        db.commit()

    create_in_app_notification(
        db,
        user_id=user.id,
        title="SUPPORT_TICKET_CREATED",
        message=f"Support ticket {res['ticket_ref']}: {body.subject.strip()}",
        category="SUPPORT",
        open_url="Support",
    )

    return SupportTicketCreateResponse(
        ok=True,
        ticket_id=int(res["ticket_id"]),
        ticket_ref=str(res["ticket_ref"]),
        stage=str(res["stage"]),
        team=str(res["team"]),
        partner_id=int(res["partner_id"]),
    )


@router.get("/support/tickets", response_model=SupportTicketListResponse)
def get_my_support_tickets(
    limit: int = Query(default=20, ge=1, le=50),
    user: User = Depends(_get_current_user),
) -> SupportTicketListResponse:
    """List live Odoo 19 Helpdesk tickets belonging to the authenticated user."""
    connected = bool(settings.ODOO_SYNC_ENABLED and is_odoo_configured())
    if not connected:
        return SupportTicketListResponse(odoo_connected=False, total=0, items=[])

    try:
        rows = list_odoo_user_tickets(email=user.email, partner_id=user.odoo_partner_id, limit=limit)
    except Exception as exc:
        logger.warning("Failed to list Odoo Helpdesk tickets for %s: %s", user.email, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not retrieve support tickets from HSO Trading Helpdesk.",
        )

    return SupportTicketListResponse(
        odoo_connected=True,
        total=len(rows),
        items=[SupportTicketOut(**r) for r in rows],
    )


@router.post("/support/feedback", response_model=SupportTicketCreateResponse, status_code=status.HTTP_201_CREATED)
def submit_platform_feedback(
    body: FeedbackSubmitRequest,
    request: Request,
    user: User | None = Depends(_get_optional_user),
    db: Session = Depends(get_db),
) -> SupportTicketCreateResponse:
    """Submit structured platform feedback to Odoo 19 Helpdesk ('Customer Care', tagged 'Feedback')."""
    _enforce_form_rate_limit(request, "feedback", max_attempts=12)
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Feedback service is temporarily unavailable.",
        )

    resolved_email = (user.email if user else None) or body.email
    if not resolved_email:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Email is required when submitting feedback without an active session.",
        )

    resolved_name = (
        (" ".join(p for p in [user.first_name, user.last_name] if p).strip() if user else "")
        or (body.full_name or "").strip()
        or resolved_email.split("@")[0]
    )
    resolved_company = (body.company or "").strip() or (user.company if user else None)
    category = "complaint" if body.feedback_type == "complaint" else "feedback"

    try:
        res = create_odoo_support_ticket(
            full_name=resolved_name,
            email=resolved_email,
            subject=f"{body.subject.strip()} ({body.feedback_type})",
            message=body.message,
            category=category,
            priority="2" if body.feedback_type == "complaint" else "1",
            company=resolved_company,
            phone=user.phone if user else None,
            context_url=body.context_url,
            existing_partner_id=user.odoo_partner_id if user else None,
            team_preference="customer care",
            rating=body.rating,
        )
    except Exception as exc:
        logger.error("Failed to submit Odoo feedback for %s: %s", resolved_email, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not submit feedback to HSO Trading.",
        )

    if user and not user.odoo_partner_id and res.get("partner_id"):
        user.odoo_partner_id = str(res["partner_id"])
        db.add(user)
        db.commit()

    return SupportTicketCreateResponse(
        ok=True,
        ticket_id=int(res["ticket_id"]),
        ticket_ref=str(res["ticket_ref"]),
        stage=str(res["stage"]),
        team=str(res["team"]),
        partner_id=int(res["partner_id"]),
    )
