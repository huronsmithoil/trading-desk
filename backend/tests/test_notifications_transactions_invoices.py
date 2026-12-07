"""Tests for In-App Notifications, User Transactions Ledger, and Odoo 19 Invoices Bridge."""
from __future__ import annotations

import base64
import sys
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

_BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.auth.rate_limit import reset_rate_limits  # noqa: E402
from app.auth.security_jwt import create_access_token  # noqa: E402
from app.auth.security_passwords import hash_password  # noqa: E402
from app.config import settings  # noqa: E402
from app.db.database import Base, get_db  # noqa: E402
from app.db.models import InAppNotification, User, WalletTransaction  # noqa: E402
from app.integrations import odoo_bridge  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services.mailer import HSOTradingMailer, get_mailer  # noqa: E402


class _SilentTransport:
    def __init__(self) -> None:
        self.messages: list[Any] = []

    def __call__(self, msg: Any) -> None:
        self.messages.append(msg)


@pytest.fixture()
def desk_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    reset_rate_limits()
    monkeypatch.setattr(settings, "ODOO_SYNC_ENABLED", False)
    monkeypatch.setattr(settings, "ODOO_URL", "https://erp.hsotrading.com")
    monkeypatch.setattr(settings, "ODOO_DB", "hsodb")
    monkeypatch.setattr(settings, "ODOO_API_KEY", "test_key_123")

    db_file = tmp_path / "test_notif_tx_inv.db"
    engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)

    app = create_app()
    mailer = HSOTradingMailer(transport=_SilentTransport())

    def _override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_mailer] = lambda: mailer

    with TestClient(app) as client:
        db = TestingSession()
        u1 = User(
            email="trader1@hsotrading.com",
            password_hash=hash_password("StrongPass123!"),
            is_active=True,
            first_name="Andres",
            last_name="Flores",
            odoo_partner_id="101",
            kyc_gate="G5",
            kyc_status="APPROVED",
        )
        u2 = User(
            email="trader2@hsotrading.com",
            password_hash=hash_password("StrongPass123!"),
            is_active=True,
            first_name="Maria",
            last_name="Gomez",
            odoo_partner_id="202",
            kyc_gate="G2",
            kyc_status="PENDING_REVIEW",
        )
        db.add_all([u1, u2])
        db.commit()
        db.refresh(u1)
        db.refresh(u2)
        t1 = create_access_token(subject=str(u1.id))
        t2 = create_access_token(subject=str(u2.id))
        db.close()
        yield client, TestingSession, u1, u2, t1, t2

    app.dependency_overrides.clear()
    engine.dispose()


def test_notifications_crud_bola_and_kyc_auto_event(desk_env):
    client, SessionLocal, u1, u2, t1, t2 = desk_env
    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    db = SessionLocal()
    n1 = InAppNotification(
        user_id=u1.id,
        title="ACCOUNT_ACTIVATED",
        message="Welcome to HSO Trading.",
        category="SYSTEM",
        open_url="Home",
    )
    n2 = InAppNotification(
        user_id=u2.id,
        title="KYC_SUBMITTED",
        message="Private notice for user 2.",
        category="KYC",
        open_url="Due Diligence",
    )
    db.add_all([n1, n2])
    db.commit()
    db.refresh(n1)
    db.refresh(n2)
    db.close()

    # Unread count and isolation
    assert client.get("/api/notifications/unread-count", headers=h1).json()["unread_count"] == 1
    list_u1 = client.get("/api/notifications", headers=h1).json()
    assert len(list_u1) == 1
    assert list_u1[0]["title"] == "ACCOUNT_ACTIVATED"

    # Cross-user BOLA must fail with 404
    assert client.post(f"/api/notifications/{n2.id}/read", headers=h1).status_code == 404
    assert client.delete(f"/api/notifications/{n2.id}", headers=h1).status_code == 404

    # Read & mark-all-read
    assert client.post(f"/api/notifications/{n1.id}/read", headers=h1).status_code == 200
    assert client.get("/api/notifications/unread-count", headers=h1).json()["unread_count"] == 0

    # KYC submit auto-emits notification for user 1
    fake_pdf = base64.b64encode(b"%PDF-1.4\n%test-kyc-doc-bytes-123456").decode("ascii")
    res_kyc = client.post(
        "/api/auth/kyc/submit",
        headers=h1,
        json={
            "document_type": "passport",
            "document_number": "P-998877",
            "full_name": "Andres Flores",
            "front_filename": "passport.pdf",
            "front_image_base64": fake_pdf,
        },
    )
    assert res_kyc.status_code == 200
    assert client.get("/api/notifications/unread-count", headers=h1).json()["unread_count"] == 1
    assert client.post("/api/notifications/read-all", headers=h1).json()["success"] is True
    assert client.get("/api/notifications/unread-count", headers=h1).json()["unread_count"] == 0

    # User 2 still owns n2 cleanly
    assert client.delete(f"/api/notifications/{n2.id}", headers=h2).status_code == 200


def test_transactions_ledger_filtering_summary_and_bola(desk_env):
    client, SessionLocal, u1, u2, t1, _ = desk_env
    h1 = {"Authorization": f"Bearer {t1}"}

    db = SessionLocal()
    db.add_all(
        [
            WalletTransaction(
                idempotency_key="tx-u1-1",
                user_id=u1.id,
                commodity_symbol="FT-CRU-WTI-CUSH",
                transaction_type="CREDIT",
                amount=5000.0,
                balance_before=0.0,
                balance_after=5000.0,
                currency="USD",
                counterparty="HSO Treasury Desk",
                payment_method="Wire",
                reference_id="WIRE-1001",
                description="Initial margin deposit",
                status="COMPLETED",
            ),
            WalletTransaction(
                idempotency_key="tx-u1-2",
                user_id=u1.id,
                commodity_symbol="USD",
                transaction_type="INVOICE_PAYMENT",
                amount=1200.0,
                balance_before=5000.0,
                balance_after=3800.0,
                currency="USD",
                counterparty="HSO Billing",
                payment_method="ACH",
                reference_id="INV-2026-001",
                description="Logistics fee settlement",
                status="COMPLETED",
            ),
            WalletTransaction(
                idempotency_key="tx-u2-1",
                user_id=u2.id,
                commodity_symbol="USD",
                transaction_type="CREDIT",
                amount=99999.0,
                balance_before=0.0,
                balance_after=99999.0,
                currency="USD",
                status="COMPLETED",
            ),
        ]
    )
    db.commit()
    db.close()

    summary = client.get("/api/transactions/summary?days=30", headers=h1).json()
    assert summary["total_credits"] == 5000.0
    assert summary["total_debits"] == 1200.0
    assert summary["net_cash_flow"] == 3800.0
    assert summary["transaction_count"] == 2

    debits = client.get("/api/transactions?days=30&tx_type=debits", headers=h1).json()
    assert debits["total"] == 1
    assert debits["items"][0]["reference_id"] == "INV-2026-001"


def test_invoices_test_mode_and_live_odoo19_mapping(desk_env, monkeypatch: pytest.MonkeyPatch):
    client, _, _, _, t1, _ = desk_env
    h1 = {"Authorization": f"Bearer {t1}"}

    # 1. Default TEST_MODE (ODOO_SYNC_ENABLED=False)
    res_test = client.get("/api/invoices/my-invoices", headers=h1)
    assert res_test.status_code == 200
    body_test = res_test.json()
    assert body_test["mode"] == "TEST_MODE"
    assert body_test["odoo_connected"] is False
    assert body_test["items"] == []

    # 2. Simulated LIVE Odoo 19 response (zero hsotrade.com leak)
    monkeypatch.setattr(settings, "ODOO_SYNC_ENABLED", True)

    def _fake_odoo_call(model: str, method: str, payload: dict[str, Any], timeout: float = 12.0):
        assert model == "account.move"
        assert method == "search_read"
        domain = payload.get("domain", [])
        # Ensure partner_id scoping
        assert ["partner_id", "in", [101]] in domain
        return [
            {
                "id": 42,
                "name": "INV/2026/00042",
                "partner_id": [101, "Andres Flores"],
                "invoice_date": "2026-12-01",
                "invoice_date_due": "2026-12-15",
                "amount_total": 2450.0,
                "amount_residual": 450.0,
                "amount_untaxed": 2200.0,
                "amount_tax": 250.0,
                "currency_id": [1, "USD"],
                "state": "posted",
                "payment_state": "partial",
                "move_type": "out_invoice",
                "access_token": "tok_secure_42",
            }
        ]

    monkeypatch.setattr(odoo_bridge, "odoo_json2_call", _fake_odoo_call)

    res_live = client.get("/api/invoices/my-invoices", headers=h1)
    assert res_live.status_code == 200
    body_live = res_live.json()
    assert body_live["mode"] == "LIVE"
    assert body_live["odoo_connected"] is True
    assert body_live["total"] == 1
    assert body_live["summary"]["total_billed"] == 2450.0
    assert body_live["summary"]["total_pending"] == 450.0
    assert body_live["items"][0]["invoice_portal_url"] == "https://erp.hsotrading.com/my/invoices/42?access_token=tok_secure_42"
    assert "hsotrade.com" not in str(body_live)

    portal_res = client.get("/api/invoices/42/portal-url", headers=h1)
    assert portal_res.status_code == 200
    assert portal_res.json()["portal_url"] == "https://erp.hsotrading.com/my/invoices/42?access_token=tok_secure_42"


def test_market_favorites_persistence_and_bola(desk_env):
    client, _, _, _, t1, t2 = desk_env
    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    # Unauthenticated access rejected
    assert client.get("/api/preferences/market-favorites").status_code == 401

    # Initially empty for user 1
    r0 = client.get("/api/preferences/market-favorites", headers=h1)
    assert r0.status_code == 200
    assert r0.json()["items"] == []

    # Save favorites with duplicates & mixed case -> normalized preserving order
    r_put = client.put(
        "/api/preferences/market-favorites",
        headers=h1,
        json={"items": ["ft-cru-wti-cush", "  FT-NG-HH-LA  ", "FT-CRU-WTI-CUSH", "FT-CRU-BRENT-NS"]},
    )
    assert r_put.status_code == 200
    assert r_put.json()["items"] == ["FT-CRU-WTI-CUSH", "FT-NG-HH-LA", "FT-CRU-BRENT-NS"]

    # Reloaded cleanly for user 1
    r_get1 = client.get("/api/preferences/market-favorites", headers=h1)
    assert r_get1.status_code == 200
    assert r_get1.json()["items"] == ["FT-CRU-WTI-CUSH", "FT-NG-HH-LA", "FT-CRU-BRENT-NS"]

    # User 2 remains isolated (zero cross-user leakage)
    r_get2 = client.get("/api/preferences/market-favorites", headers=h2)
    assert r_get2.status_code == 200
    assert r_get2.json()["items"] == []
