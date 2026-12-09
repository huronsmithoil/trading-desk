"""Per-user persistent workspace preferences API (market favorites synced across sessions)."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.auth_router import _get_current_user
from app.db.database import get_db
from app.db.models import User, UserPreference

router = APIRouter(prefix="/preferences", tags=["Preferences"])

FAVORITES_KEY = "market_favorites"
MAX_FAVORITES = 100


class MarketFavoritesIn(BaseModel):
    items: list[str] = Field(default_factory=list, max_length=200)


class MarketFavoritesOut(BaseModel):
    items: list[str]
    updated_at: Optional[str] = None


def _normalize_symbols(raw_items: list[str]) -> list[str]:
    """Normalize symbol list to unique uppercase strings, preserving user order and enforcing max length."""
    seen: set[str] = set()
    normalized: list[str] = []
    for raw in raw_items:
        clean = str(raw or "").strip().upper()[:48]
        if not clean or clean in seen:
            continue
        seen.add(clean)
        normalized.append(clean)
        if len(normalized) >= MAX_FAVORITES:
            break
    return normalized


@router.get("/market-favorites", response_model=MarketFavoritesOut)
def get_market_favorites(
    db: Session = Depends(get_db),
    current_user: User = Depends(_get_current_user),
) -> MarketFavoritesOut:
    """Return authenticated user's persisted market favorites list (strictly user-scoped)."""
    pref = (
        db.query(UserPreference)
        .filter(UserPreference.user_id == current_user.id, UserPreference.key == FAVORITES_KEY)
        .first()
    )
    if not pref:
        return MarketFavoritesOut(items=[], updated_at=None)

    try:
        parsed = json.loads(pref.value_json or "{}")
    except Exception:
        parsed = {}
    items = parsed.get("items", []) if isinstance(parsed, dict) else []
    clean = _normalize_symbols([str(x) for x in items]) if isinstance(items, list) else []
    return MarketFavoritesOut(
        items=clean,
        updated_at=pref.updated_at.isoformat() if pref.updated_at else None,
    )


@router.put("/market-favorites", response_model=MarketFavoritesOut)
def put_market_favorites(
    payload: MarketFavoritesIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_get_current_user),
) -> MarketFavoritesOut:
    """Save authenticated user's market favorites list idempotently (strictly user-scoped)."""
    clean = _normalize_symbols(payload.items)
    serialized = json.dumps({"items": clean})
    now = datetime.now(timezone.utc)

    pref = (
        db.query(UserPreference)
        .filter(UserPreference.user_id == current_user.id, UserPreference.key == FAVORITES_KEY)
        .first()
    )
    if pref:
        pref.value_json = serialized
        pref.updated_at = now
    else:
        pref = UserPreference(
            user_id=current_user.id,
            key=FAVORITES_KEY,
            value_json=serialized,
            updated_at=now,
        )
        db.add(pref)

    db.commit()
    db.refresh(pref)
    return MarketFavoritesOut(
        items=clean,
        updated_at=pref.updated_at.isoformat() if pref.updated_at else now.isoformat(),
    )
