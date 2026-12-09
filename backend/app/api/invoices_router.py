"""Customer Invoices router wired to Odoo 19 ERP with TEST_MODE fallback."""
from __future__ import annotations

import logging
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from app.auth.auth_router import _get_current_user
from app.config import settings
from app.db.models import User
from app.integrations.odoo_bridge import (
    get_customer_invoice_portal_url_odoo,
    is_odoo_configured,
    list_customer_invoices_odoo,
)

logger = logging.getLogger("app.api.invoices")
router = APIRouter(prefix="/invoices", tags=["Invoices"])


class InvoiceSummaryOut(BaseModel):
    total_billed: float = 0.0
    total_paid: float = 0.0
    total_pending: float = 0.0
    overdue_count: int = 0


class InvoiceOut(BaseModel):
    id: int
    name: str
    partner_name: Optional[str] = None
    invoice_date: Optional[str] = None
    invoice_date_due: Optional[str] = None
    amount_total: float = 0.0
    amount_residual: float = 0.0
    amount_untaxed: Optional[float] = None
    amount_tax: Optional[float] = None
    currency_symbol: str = "USD"
    state: str = "draft"
    payment_state: str = "not_paid"
    move_type: str = "out_invoice"
    invoice_portal_url: Optional[str] = None


class InvoiceListResponse(BaseModel):
    status: str = "OK"
    mode: str = "TEST_MODE"
    odoo_connected: bool = False
    total: int = 0
    summary: InvoiceSummaryOut
    items: list[InvoiceOut]


@router.get("/my-invoices", response_model=InvoiceListResponse)
def get_my_invoices(
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    include_paid: bool = Query(True),
    current_user: User = Depends(_get_current_user),
) -> InvoiceListResponse:
    """Return customer invoices from Odoo 19 strictly scoped to the authenticated user."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        return InvoiceListResponse(
            status="OK",
            mode="TEST_MODE",
            odoo_connected=False,
            total=0,
            summary=InvoiceSummaryOut(),
            items=[],
        )

    try:
        rows = list_customer_invoices_odoo(
            email=current_user.email,
            partner_id=current_user.odoo_partner_id,
            limit=limit,
            offset=offset,
            include_paid=include_paid,
        )
    except Exception as exc:
        logger.warning("Failed fetching Odoo invoices for %s: %s", current_user.email, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not retrieve billing invoices from HSO Trading ERP.",
        )

    today_iso = date.today().isoformat()
    total_billed = 0.0
    total_pending = 0.0
    overdue_count = 0
    for inv in rows:
        total_amt = float(inv.get("amount_total") or 0.0)
        residual_amt = float(inv.get("amount_residual") or 0.0)
        total_billed += total_amt
        if inv.get("payment_state") != "paid":
            total_pending += residual_amt
            due = inv.get("invoice_date_due")
            if isinstance(due, str) and due and due < today_iso:
                overdue_count += 1

    total_paid = max(0.0, total_billed - total_pending)
    return InvoiceListResponse(
        status="OK",
        mode="LIVE",
        odoo_connected=True,
        total=len(rows),
        summary=InvoiceSummaryOut(
            total_billed=round(total_billed, 2),
            total_paid=round(total_paid, 2),
            total_pending=round(total_pending, 2),
            overdue_count=overdue_count,
        ),
        items=[InvoiceOut(**inv) for inv in rows],
    )


@router.get("/{invoice_id}/portal-url")
def get_invoice_portal_url_endpoint(
    invoice_id: int,
    current_user: User = Depends(_get_current_user),
) -> dict[str, str]:
    """Return validated Odoo 19 portal URL for an invoice owned by the current user."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="ERP billing sync is in test mode (Odoo disconnected).",
        )

    try:
        portal_url = get_customer_invoice_portal_url_odoo(
            invoice_id=invoice_id,
            email=current_user.email,
            partner_id=current_user.odoo_partner_id,
        )
    except Exception as exc:
        logger.warning("Failed generating invoice portal URL (%s): %s", invoice_id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not resolve invoice portal URL.",
        )

    if not portal_url:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found.")
    return {"portal_url": portal_url}
