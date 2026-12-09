"""Persistent in-app notification helper (shared across routers with zero circular imports)."""
from __future__ import annotations

import logging
from typing import Optional

from sqlalchemy.orm import Session

from app.db.models import InAppNotification

logger = logging.getLogger("app.services.notifications")

_ALLOWED_INTERNAL_SECTIONS = {
    "Home",
    "Dashboards",
    "News",
    "Market Price",
    "Due Diligence",
    "Transactions",
    "P2P",
    "Trading",
    "Certificate of Analysis",
    "Portfolio",
    "Support",
    "Releases",
}


def sanitize_open_url(target: Optional[str]) -> Optional[str]:
    """Allow only internal Dashboard sections or safe relative SPA routes (anti open-redirect)."""
    if not target:
        return None
    clean = target.strip()
    if clean in _ALLOWED_INTERNAL_SECTIONS:
        return clean
    if clean.startswith("/") and not clean.startswith("//") and "://" not in clean:
        return clean[:255]
    return None


def create_in_app_notification(
    db: Session,
    *,
    user_id: int,
    title: str,
    message: str,
    category: str = "SYSTEM",
    open_url: Optional[str] = None,
) -> Optional[InAppNotification]:
    """Persist an in-app notification safely without interrupting parent workflows."""
    try:
        item = InAppNotification(
            user_id=user_id,
            title=title[:255],
            message=message[:2000],
            category=(category or "SYSTEM").upper()[:64],
            open_url=sanitize_open_url(open_url),
            is_read=False,
        )
        db.add(item)
        db.commit()
        db.refresh(item)
        return item
    except Exception as exc:
        logger.debug("Non-blocking failure persisting notification for user %s: %s", user_id, exc)
        db.rollback()
        return None
