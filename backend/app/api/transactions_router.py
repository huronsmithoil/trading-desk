"""Auditable user transactions & cash-flow summary router (zero synthetic data)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.auth.auth_router import _get_current_user
from app.db.database import get_db
from app.db.models import User, WalletTransaction

router = APIRouter(prefix="/transactions", tags=["Transactions"])

_DEBIT_TYPES = {"DEBIT", "FEE", "ESCROW_LOCK", "WITHDRAWAL", "INVOICE_PAYMENT"}


class TransactionItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    idempotency_key: str
    commodity_symbol: str
    transaction_type: str
    direction: str
    amount: float
    balance_before: float
    balance_after: float
    currency: str
    counterparty: Optional[str] = None
    payment_method: Optional[str] = None
    reference_id: Optional[str] = None
    description: Optional[str] = None
    status: str
    created_at: datetime


class TransactionListResponse(BaseModel):
    status: str = "OK"
    days: int
    total: int
    items: list[TransactionItemOut]


class TransactionSummaryResponse(BaseModel):
    status: str = "OK"
    days: int
    total_debits: float
    total_credits: float
    net_cash_flow: float
    transaction_count: int


def _is_debit(tx_type: str) -> bool:
    return (tx_type or "").upper() in _DEBIT_TYPES


@router.get("", response_model=TransactionListResponse)
def list_user_transactions(
    days: int = Query(30, ge=1, le=365),
    tx_type: Literal["all", "debits", "credits"] = Query("all"),
    search: Optional[str] = Query(None, max_length=120),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(_get_current_user),
) -> TransactionListResponse:
    """List settled ledger transactions strictly scoped to the authenticated user."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (
        db.query(WalletTransaction)
        .filter(
            WalletTransaction.user_id == current_user.id,
            WalletTransaction.created_at >= since,
        )
        .order_by(WalletTransaction.created_at.desc(), WalletTransaction.id.desc())
        .limit(limit)
        .all()
    )

    q = (search or "").strip().lower()
    items: list[TransactionItemOut] = []
    for row in rows:
        is_deb = _is_debit(row.transaction_type)
        if tx_type == "debits" and not is_deb:
            continue
        if tx_type == "credits" and is_deb:
            continue
        if q:
            haystack = " ".join(
                str(x or "")
                for x in (
                    row.commodity_symbol,
                    row.transaction_type,
                    row.counterparty,
                    row.payment_method,
                    row.reference_id,
                    row.description,
                )
            ).lower()
            if q not in haystack:
                continue

        items.append(
            TransactionItemOut(
                id=row.id,
                idempotency_key=row.idempotency_key,
                commodity_symbol=row.commodity_symbol,
                transaction_type=row.transaction_type,
                direction="debit" if is_deb else "credit",
                amount=round(float(row.amount), 2),
                balance_before=round(float(row.balance_before), 2),
                balance_after=round(float(row.balance_after), 2),
                currency=row.currency,
                counterparty=row.counterparty,
                payment_method=row.payment_method,
                reference_id=row.reference_id,
                description=row.description,
                status=row.status,
                created_at=row.created_at,
            )
        )

    return TransactionListResponse(status="OK", days=days, total=len(items), items=items)


@router.get("/summary", response_model=TransactionSummaryResponse)
def get_transaction_summary(
    days: int = Query(30, ge=1, le=365),
    db: Session = Depends(get_db),
    current_user: User = Depends(_get_current_user),
) -> TransactionSummaryResponse:
    """Compute debit/credit cash-flow KPIs strictly from user-owned ledger entries."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (
        db.query(WalletTransaction)
        .filter(
            WalletTransaction.user_id == current_user.id,
            WalletTransaction.created_at >= since,
        )
        .all()
    )

    total_debits = 0.0
    total_credits = 0.0
    for row in rows:
        amt = abs(float(row.amount or 0.0))
        if _is_debit(row.transaction_type):
            total_debits += amt
        else:
            total_credits += amt

    return TransactionSummaryResponse(
        status="OK",
        days=days,
        total_debits=round(total_debits, 2),
        total_credits=round(total_credits, 2),
        net_cash_flow=round(total_credits - total_debits, 2),
        transaction_count=len(rows),
    )
