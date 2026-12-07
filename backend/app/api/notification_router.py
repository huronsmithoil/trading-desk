"""In-app notification endpoints strictly scoped per authenticated user."""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.auth.auth_router import _get_current_user
from app.db.database import get_db
from app.db.models import InAppNotification, User
from app.services.notification_service import create_in_app_notification, sanitize_open_url

logger = logging.getLogger("app.api.notifications")
router = APIRouter(prefix="/notifications", tags=["Notifications"])


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    title: str
    message: str
    category: str
    open_url: Optional[str] = None
    is_read: bool
    created_at: datetime


@router.get("", response_model=list[NotificationResponse])
def get_user_notifications(
    limit: int = Query(default=50, ge=1, le=100),
    unread_only: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(_get_current_user),
) -> list[InAppNotification]:
    """Return in-app notifications belonging exclusively to the authenticated user."""
    query = (
        db.query(InAppNotification)
        .filter(InAppNotification.user_id == current_user.id)
        .order_by(InAppNotification.created_at.desc(), InAppNotification.id.desc())
    )
    if unread_only:
        query = query.filter(InAppNotification.is_read.is_(False))
    return query.limit(limit).all()


@router.get("/unread-count")
def get_unread_notifications_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(_get_current_user),
) -> dict[str, int]:
    """Return unread notification count for the header bell badge."""
    count = (
        db.query(InAppNotification)
        .filter(InAppNotification.user_id == current_user.id, InAppNotification.is_read.is_(False))
        .count()
    )
    return {"unread_count": int(count)}


@router.post("/{notification_id}/read")
def mark_notification_as_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(_get_current_user),
) -> dict:
    """Mark a single user-owned notification as read."""
    notif = (
        db.query(InAppNotification)
        .filter(InAppNotification.id == notification_id, InAppNotification.user_id == current_user.id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    if not notif.is_read:
        notif.is_read = True
        db.add(notif)
        db.commit()
    return {"success": True, "id": notification_id}


@router.post("/read-all")
def mark_all_notifications_as_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(_get_current_user),
) -> dict:
    """Mark all unread notifications of the authenticated user as read."""
    updated = (
        db.query(InAppNotification)
        .filter(InAppNotification.user_id == current_user.id, InAppNotification.is_read.is_(False))
        .update({"is_read": True}, synchronize_session=False)
    )
    db.commit()
    return {"success": True, "updated": int(updated or 0), "checked_at": datetime.now(timezone.utc).isoformat()}


@router.delete("/{notification_id}")
def delete_notification(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(_get_current_user),
) -> dict:
    """Delete a single user-owned notification permanently."""
    notif = (
        db.query(InAppNotification)
        .filter(InAppNotification.id == notification_id, InAppNotification.user_id == current_user.id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    db.delete(notif)
    db.commit()
    return {"success": True, "id": notification_id}
