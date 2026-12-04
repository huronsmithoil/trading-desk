"""Integration tests for the Odoo 19 Demo <-> trading-desk-develop bridge & FuelTrack normalization."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

_BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.auth.rate_limit import reset_rate_limits  # noqa: E402
from app.config import settings  # noqa: E402
from app.db.database import Base, get_db  # noqa: E402
from app.db.models.auth_models import User  # noqa: E402
from app.integrations.fueltrack.client import FuelTrackClient, reset_fueltrack_client  # noqa: E402
from app.integrations.odoo_bridge import compute_hmac_hex  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services.mailer import HSOTradingMailer, get_mailer  # noqa: E402


class _SilentTransport:
    def __init__(self) -> None:
        self.messages: list[Any] = []

    def __call__(self, msg: Any) -> None:
        self.messages.append(msg)


@pytest.fixture()
def bridge_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    reset_rate_limits()
    monkeypatch.setattr(settings, "ODOO_SYNC_ENABLED", False)
    monkeypatch.setattr(settings, "ODOO_KYC_WEBHOOK_SECRET", "test_kyc_webhook_secret_64chars_00000000000000000000000000000000")
    monkeypatch.setattr(settings, "ODOO_BRIDGE_HMAC_SECRET", "test_bridge_hmac_secret_64chars_00000000000000000000000000000000")
    monkeypatch.setattr(settings, "FRONTEND_URL", "http://127.0.0.1:5173/desk")
    monkeypatch.setattr(settings, "DESK_EXECUTION_MODE", "SIMULATED")

    db_file = tmp_path / "test_odoo_bridge.db"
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

    transport = _SilentTransport()
    mailer = HSOTradingMailer(transport=transport)
    app = create_app()

    def _override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_mailer] = lambda: mailer

    with TestClient(app) as client:
        yield client, TestingSession, transport

    app.dependency_overrides.clear()
    engine.dispose()


def test_desk_health_reports_fueltrack_and_simulated_mode(bridge_env):
    client, _, _ = bridge_env
    resp = client.get("/api/desk/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["market_source"] == "FuelTrack"
    assert data["execution_mode"] == "SIMULATED"


def test_kyc_gate_webhook_hmac_validation_promote_and_revoke_g7(bridge_env, monkeypatch: pytest.MonkeyPatch):
    import re
    from urllib.parse import parse_qs, urlparse

    client, SessionLocal, transport = bridge_env
    monkeypatch.setattr(
        "app.auth.auth_router.sync_signup_to_odoo",
        lambda _user: ("777", "9001", "G0"),
    )

    # 1. Signup & activate user linked to Odoo partner 777
    signup = client.post(
        "/api/auth/signup",
        json={
            "account_type": "business",
            "email": "kyc.trader@hsotrading.com",
            "first_name": "Elena",
            "last_name": "Vargas",
            "company": "HSO Energy Partners",
            "website": "https://hsoenergy.example.com",
            "employee_count": "11-50",
            "country": "United States",
            "phone": "+18669545938",
        },
    )
    assert signup.status_code == 201
    msg = transport.messages[0]
    text_body = ""
    for part in msg.walk():
        if part.get_content_type() == "text/plain":
            text_body = part.get_payload(decode=True).decode("utf-8")
    url_match = re.search(r"https?://[^\s<>\"']+", text_body)
    assert url_match
    act_token = parse_qs(urlparse(url_match.group(0)).query)["t"][0]

    act = client.post(f"/api/auth/activation?t={act_token}", json={"password": "SecurePassword2026"})
    assert act.status_code == 200
    access_token = act.json()["access_token"]
    headers = {"Authorization": f"Bearer {access_token}"}

    # Initial profile -> G0 observer mode
    prof_g0 = client.get("/api/auth/profile", headers=headers)
    assert prof_g0.status_code == 200
    p0 = prof_g0.json()
    assert p0["kyc_gate"] == "G0"
    assert p0["observer_mode"] is True
    assert p0["kyc_status"] == "UNVERIFIED"
    assert p0["odoo_partner_id"] == "777"
    assert p0["odoo_lead_id"] == "9001"

    # 2. Invalid HMAC rejected with 401
    bad_body = json.dumps({"partner_id": 777, "kyc_gate": "G5"}).encode("utf-8")
    bad_wh = client.post(
        "/api/desk/webhooks/kyc-gate",
        content=bad_body,
        headers={"Content-Type": "application/json", "X-HSO-Signature": "deadbeef"},
    )
    assert bad_wh.status_code == 401

    # 3. Valid HMAC promoting G0 -> G5
    g5_body = json.dumps(
        {
            "event_id": "evt-g5-001",
            "partner_id": 777,
            "previous_gate": "G4",
            "kyc_gate": "G5",
            "is_desk_enabled": True,
        },
        separators=(",", ":"),
    ).encode("utf-8")
    g5_sig = compute_hmac_hex(settings.ODOO_KYC_WEBHOOK_SECRET, g5_body)
    wh_g5 = client.post(
        "/api/desk/webhooks/kyc-gate",
        content=g5_body,
        headers={"Content-Type": "application/json", "X-HSO-Signature": g5_sig},
    )
    assert wh_g5.status_code == 200
    assert wh_g5.json()["updated_users"] == 1
    assert wh_g5.json()["revoked_sessions"] == 0

    prof_g5 = client.get("/api/auth/profile", headers=headers)
    assert prof_g5.status_code == 200
    assert prof_g5.json()["kyc_gate"] == "G5"
    assert prof_g5.json()["observer_mode"] is False
    assert prof_g5.json()["kyc_status"] == "APPROVED"

    # 4. Valid HMAC revoking G5 -> G7 kills active sessions immediately
    g7_body = json.dumps(
        {
            "event_id": "evt-g7-002",
            "partner_id": 777,
            "previous_gate": "G5",
            "kyc_gate": "G7",
            "is_desk_enabled": False,
            "revoked_reason": "Compliance review hold",
        },
        separators=(",", ":"),
    ).encode("utf-8")
    g7_sig = compute_hmac_hex(settings.ODOO_KYC_WEBHOOK_SECRET, g7_body)
    wh_g7 = client.post(
        "/api/desk/webhooks/kyc-gate",
        content=g7_body,
        headers={"Content-Type": "application/json", "X-HSO-Signature": g7_sig},
    )
    assert wh_g7.status_code == 200
    assert wh_g7.json()["revoked_sessions"] >= 1

    # Immediate kill: both Bearer profile and cookie session-check must deny access
    assert client.get("/api/auth/profile", headers=headers).status_code == 401
    sess = client.get("/api/auth/session-check")
    assert sess.status_code == 200
    assert sess.json()["authenticated"] is False

    # DB confirms user is G7 / REVOKED
    with SessionLocal() as db:
        u = db.query(User).filter(User.email == "kyc.trader@hsotrading.com").first()
        assert u is not None
        assert u.kyc_gate == "G7"
        assert u.kyc_status == "REVOKED"


def test_odoo_sso_callback_creates_user_sets_cookie_and_blocks_g7(bridge_env, monkeypatch: pytest.MonkeyPatch):
    client, _, _ = bridge_env

    # 1. Valid G5 SSO exchange -> 302 to /desk/home with hso_logged_in=1 cookie
    monkeypatch.setattr(
        "app.auth.auth_router.exchange_odoo_sso_code",
        lambda _code: {
            "user_id": 12,
            "partner_id": 501,
            "company_id": 1,
            "email": "desk.trader@hsotrading.com",
            "full_name": "Samuel Trader",
            "kyc_gate": "G5",
            "is_desk_enabled": True,
            "revoked": False,
        },
    )
    resp = client.get("/api/desk/auth/callback?code=validcode12345&next=/transactions", follow_redirects=False)
    assert resp.status_code == 302
    assert resp.headers["location"] == "http://127.0.0.1:5173/desk/home"
    assert resp.cookies.get("hso_logged_in") == "1"

    prof = client.get("/api/auth/profile")
    assert prof.status_code == 200
    assert prof.json()["email"] == "desk.trader@hsotrading.com"
    assert prof.json()["kyc_gate"] == "G5"
    assert prof.json()["observer_mode"] is False
    assert prof.json()["odoo_partner_id"] == "501"

    # Open-redirect protection
    resp_evil = client.get("/api/desk/auth/callback?code=validcode12345&next=//evil.example.com", follow_redirects=False)
    assert resp_evil.status_code == 302
    assert resp_evil.headers["location"] == "http://127.0.0.1:5173/desk/home"

    # 2. Revoked G7 SSO exchange -> 403 Forbidden (no session issued)
    monkeypatch.setattr(
        "app.auth.auth_router.exchange_odoo_sso_code",
        lambda _code: {
            "user_id": 13,
            "partner_id": 502,
            "company_id": 1,
            "email": "blocked.trader@hsotrading.com",
            "full_name": "Blocked User",
            "kyc_gate": "G7",
            "is_desk_enabled": False,
            "revoked": True,
        },
    )
    resp_g7 = client.get("/api/desk/auth/callback?code=revokedcode123", follow_redirects=False)
    assert resp_g7.status_code == 403


def test_markets_overview_and_desk_ticker_expose_fueltrack_only(bridge_env):
    client, _, _ = bridge_env

    def mock_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/public/prices"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "ticker": "CL=F",
                            "name": "WTI Crude Oil",
                            "price": 72.45,
                            "change_pct": 1.15,
                            "category": "Crude Oil",
                            "source": "Yahoo",
                            "unit": "USD/bbl",
                        },
                        {
                            "ticker": "DDFUELUSGULF",
                            "name": "ULSD Diesel (U.S. Gulf Coast)",
                            "price": 2.48,
                            "change_pct": -0.35,
                            "category": "Destilados",
                            "source": "FRED",
                            "unit": "USD/gal",
                        },
                    ]
                },
            )
        return httpx.Response(404, json={})

    ft_client = FuelTrackClient(
        base_url="https://mock-fueltrack.local/api/v1",
        api_key="mock_key_do_not_expose",
        http_client=httpx.Client(transport=httpx.MockTransport(mock_handler)),
    )
    reset_fueltrack_client(ft_client)
    try:
        ov = client.get("/api/markets/overview?scope=all")
        assert ov.status_code == 200
        ov_data = ov.json()
        assert ov_data["sources"] == ["FuelTrack Price"]
        assert ov_data["items"]
        for it in ov_data["items"]:
            assert it["source"] == "FuelTrack Price"
        for bm in ov_data["benchmarks"]:
            assert bm["source"] == "FuelTrack Price"

        ticker = client.get("/api/desk/market/prices")
        assert ticker.status_code == 200
        t_data = ticker.json()
        assert t_data["source"] == "FuelTrack"
        assert t_data["is_stale"] is False
        assert len(t_data["items"]) >= 2
        first = t_data["items"][0]
        assert {"symbol", "price", "currency", "unit", "change_pct", "timestamp_utc", "source"} <= set(first.keys())
        assert first["source"] == "FuelTrack"
    finally:
        reset_fueltrack_client(None)


def test_crm_contact_support_tickets_and_feedback_endpoints(bridge_env, monkeypatch: pytest.MonkeyPatch):
    import re
    from urllib.parse import parse_qs, urlparse
    from app.integrations import odoo_bridge

    client, SessionLocal, transport = bridge_env
    monkeypatch.setattr(settings, "ODOO_SYNC_ENABLED", True)
    monkeypatch.setattr(settings, "ODOO_URL", "http://mock-odoo.local")
    monkeypatch.setattr(settings, "ODOO_DB", "desarrollador_3_db")
    monkeypatch.setattr(settings, "ODOO_API_KEY", "mock_odoo_key_not_real")
    odoo_bridge.reset_odoo_metadata_cache()

    calls: list[tuple[str, str, dict]] = []
    created_tickets: list[dict] = []

    def fake_json2(model: str, method: str, payload: dict, timeout: float = 12.0):
        calls.append((model, method, payload))
        if model == "crm.team" and method == "search_read":
            return [{"id": 4, "name": "Trade Desk Form"}]
        if model == "crm.tag" and method == "search_read":
            return [{"id": 1, "name": "Trading Desk"}, {"id": 2, "name": "Contact Form"}, {"id": 3, "name": "Onboarding"}]
        if model == "ir.model.fields" and method == "search_read":
            target_mdl = payload["domain"][0][2]
            if target_mdl == "crm.lead":
                return [
                    {"name": n}
                    for n in ("type", "tag_ids", "hso_consent_accepted", "hso_consent_source", "hso_counterparty_role")
                ]
            if target_mdl == "helpdesk.ticket":
                return [
                    {"name": n}
                    for n in (
                        "id",
                        "ticket_ref",
                        "name",
                        "stage_id",
                        "team_id",
                        "partner_name",
                        "partner_email",
                        "priority",
                        "tag_ids",
                        "create_date",
                        "x_company",
                        "x_phone",
                        "x_question",
                        "x_context_url",
                        "x_category",
                    )
                ]
        if model == "helpdesk.team" and method == "search_read":
            return [
                {"id": 1, "name": "Customer Care"},
                {"id": 2, "name": "External Support"},
                {"id": 3, "name": "Internal Support"},
            ]
        if model == "helpdesk.tag" and method == "search_read":
            return [
                {"id": 1, "name": "Feedback"},
                {"id": 2, "name": "Complaint"},
                {"id": 3, "name": "Question"},
                {"id": 4, "name": "Technical"},
                {"id": 5, "name": "KYC"},
                {"id": 6, "name": "Trading Desk"},
            ]
        if model == "res.partner" and method == "search_read":
            return []
        if model == "res.partner" and method == "create":
            return [888]
        if model == "crm.lead" and method == "search_read":
            return []
        if model == "crm.lead" and method == "create":
            return [5501]
        if model == "helpdesk.ticket" and method == "create":
            vals = payload["vals_list"][0]
            tid = 900 + len(created_tickets) + 1
            rec = {
                "id": tid,
                "ticket_ref": f"00{tid}",
                "name": vals["name"],
                "stage_id": [1, "New"],
                "team_id": [vals.get("team_id", 2), "Customer Care" if vals.get("team_id") == 1 else "External Support"],
                "priority": vals.get("priority", "1"),
                "create_date": "2026-12-03 15:30:00",
                "x_category": vals.get("x_category", "question"),
                "x_context_url": vals.get("x_context_url", ""),
                "x_question": vals.get("x_question", ""),
                "x_company": vals.get("x_company", ""),
                "x_phone": vals.get("x_phone", ""),
                "tag_ids": vals.get("tag_ids"),
            }
            created_tickets.append(rec)
            return [tid]
        if model == "helpdesk.ticket" and method == "search_read":
            return list(reversed(created_tickets))
        return []

    monkeypatch.setattr(odoo_bridge, "odoo_json2_call", fake_json2)

    # 1. Public CRM Contact -> creates crm.lead ONLY (zero helpdesk.ticket creations)
    crm_resp = client.post(
        "/api/crm/contact",
        json={
            "full_name": " Roberto Salas ",
            "email": "roberto.salas@energiaglobal.com",
            "company": "Energia Global SA",
            "phone": "+18669545938",
            "counterparty_role": "buyer",
            "subject": "Suministro ULSD 50,000 BBL",
            "message": "Interesados en contrato spot y cobertura paper.",
            "context_url": "http://127.0.0.1:5173/desk/",
        },
    )
    assert crm_resp.status_code == 201
    assert crm_resp.json()["lead_id"] == 5501
    assert crm_resp.json()["partner_id"] == 888
    assert len(created_tickets) == 0

    # 2. Signup + activate user to test authenticated Helpdesk Ticket & Feedback
    signup = client.post(
        "/api/auth/signup",
        json={
            "account_type": "business",
            "email": "soporte.cliente@hsotrading.com",
            "first_name": "Marco",
            "last_name": "Paz",
            "company": "PetroAndes LLC",
            "website": "https://petroandes.example.com",
            "employee_count": "11-50",
            "country": "United States",
            "phone": "+16625055091",
        },
    )
    assert signup.status_code == 201
    msg = transport.messages[-1]
    text_body = next(
        part.get_payload(decode=True).decode("utf-8")
        for part in msg.walk()
        if part.get_content_type() == "text/plain"
    )
    act_token = parse_qs(urlparse(re.search(r"https?://[^\s<>\"']+", text_body).group(0)).query)["t"][0]
    act = client.post(f"/api/auth/activation?t={act_token}", json={"password": "StrongDeskPass2026"})
    assert act.status_code == 200
    headers = {"Authorization": f"Bearer {act.json()['access_token']}"}

    # 3. Create Support Ticket -> routed to External Support (team_id=2) with populated x_* fields
    tk_resp = client.post(
        "/api/support/tickets",
        headers=headers,
        json={
            "subject": "Duda sobre curva OHLCV WTI",
            "category": "technical",
            "priority": "2",
            "message": "Necesito confirmar frecuencia de actualización en marco 1W.",
            "context_url": "http://127.0.0.1:5173/desk/home",
        },
    )
    assert tk_resp.status_code == 201
    tk_data = tk_resp.json()
    assert tk_data["ticket_id"] == 901
    assert tk_data["team"] == "External Support"
    assert created_tickets[0]["x_company"] == "PetroAndes LLC"
    assert created_tickets[0]["x_phone"] == "+16625055091"
    assert created_tickets[0]["x_category"] == "technical"
    assert created_tickets[0]["x_context_url"] == "http://127.0.0.1:5173/desk/home"

    # 4. Submit Feedback -> routed to Customer Care (team_id=1) with rating & feedback category
    fb_resp = client.post(
        "/api/support/feedback",
        headers=headers,
        json={
            "feedback_type": "suggestion",
            "subject": "Chart Experience",
            "message": "Excelente velocidad de carga de precios FuelTrack.",
            "rating": 5,
            "context_url": "http://127.0.0.1:5173/desk/home",
        },
    )
    assert fb_resp.status_code == 201
    assert fb_resp.json()["team"] == "Customer Care"
    assert created_tickets[1]["x_category"] == "feedback"

    # 5. List My Support Tickets -> returns both tickets
    list_resp = client.get("/api/support/tickets", headers=headers)
    assert list_resp.status_code == 200
    list_data = list_resp.json()
    assert list_data["odoo_connected"] is True
    assert list_data["total"] == 2
    assert list_data["items"][0]["ticket_id"] == 902
    assert list_data["items"][1]["ticket_id"] == 901

    odoo_bridge.reset_odoo_metadata_cache()


def test_kyc_express_and_quote_submit_sync_to_odoo(bridge_env, monkeypatch: pytest.MonkeyPatch):
    import base64
    import re
    from urllib.parse import parse_qs, urlparse
    from app.integrations import odoo_bridge

    client, _, transport = bridge_env
    monkeypatch.setattr(settings, "ODOO_SYNC_ENABLED", True)
    monkeypatch.setattr(settings, "ODOO_URL", "http://mock-odoo.local")
    monkeypatch.setattr(settings, "ODOO_DB", "desarrollador_3_db")
    monkeypatch.setattr(settings, "ODOO_API_KEY", "mock_odoo_key_not_real")
    odoo_bridge.reset_odoo_metadata_cache()

    state = {
        "partner_gate": "G0",
        "attachments": [],
        "messages": [],
        "gate_logs": [],
        "crm_leads": [],
        "ft_quotes": [],
    }

    def fake_json2(model: str, method: str, payload: dict, timeout: float = 12.0):
        if model == "crm.team" and method == "search_read":
            return [{"id": 4, "name": "Trade Desk Form"}]
        if model == "crm.tag" and method == "search_read":
            return [{"id": 1, "name": "Trading Desk"}]
        if model == "helpdesk.team" and method == "search_read":
            return [{"id": 1, "name": "Customer Care"}]
        if model == "helpdesk.tag" and method == "search_read":
            return []
        if model == "ir.model" and method == "search_read":
            return [{"model": "hso.fueltrack.quote"}, {"model": "hso.kyc.gate.log"}]
        if model == "ir.model.fields" and method == "search_read":
            mdl = payload["domain"][0][2]
            if mdl == "crm.lead":
                return [{"name": n} for n in ("tag_ids", "hso_consent_accepted", "hso_consent_source", "hso_counterparty_role", "hso_kyc_gate")]
            if mdl == "res.partner":
                return [{"name": "hso_kyc_gate"}]
            return []
        if model == "res.partner" and method == "search_read":
            return [{"id": 77, "name": "KYC Partner", "hso_kyc_gate": state["partner_gate"], "hso_kyc_is_desk_enabled": state["partner_gate"] == "G5"}]
        if model == "res.partner" and method == "write":
            if "hso_kyc_gate" in payload.get("vals", {}):
                state["partner_gate"] = payload["vals"]["hso_kyc_gate"]
            return True
        if model == "ir.attachment" and method == "create":
            aid = 300 + len(state["attachments"]) + 1
            state["attachments"].append((aid, payload["vals_list"][0]))
            return [aid]
        if model == "mail.message" and method == "create":
            state["messages"].append(payload["vals_list"][0])
            return [401]
        if model == "hso.kyc.gate.log" and method == "create":
            state["gate_logs"].append(payload["vals_list"][0])
            return [501]
        if model == "crm.lead" and method == "create":
            lid = 600 + len(state["crm_leads"]) + 1
            vals = payload["vals_list"][0]
            state["crm_leads"].append(
                {
                    "id": lid,
                    "name": vals["name"],
                    "expected_revenue": vals.get("expected_revenue", 0.0),
                    "stage_id": [1, "New"],
                    "team_id": [4, "Trade Desk Form"],
                    "create_date": "2026-12-03 19:55:00",
                }
            )
            return [lid]
        if model == "crm.lead" and method == "search_read":
            return [r for r in state["crm_leads"] if "Cotización FuelTrack" in r["name"]]
        if model == "crm.lead" and method == "write":
            return True
        if model == "hso.fueltrack.quote" and method == "create":
            qid = 700 + len(state["ft_quotes"]) + 1
            state["ft_quotes"].append({"id": qid, "name": f"FTQ-00{qid}", "vals": payload["vals_list"][0]})
            return [qid]
        if model == "hso.fueltrack.quote" and method == "search_read":
            return [{"id": q["id"], "name": q["name"]} for q in state["ft_quotes"][-1:]]
        return []

    monkeypatch.setattr(odoo_bridge, "odoo_json2_call", fake_json2)

    # Mock FuelTrack catalog for quote submission
    def ft_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/public/prices"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "ticker": "CL=F",
                            "name": "WTI Crude Oil",
                            "price": 75.0,
                            "change_pct": 1.2,
                            "category": "Crude Oil",
                            "source": "FuelTrack",
                            "unit": "USD/bbl",
                        }
                    ]
                },
            )
        return httpx.Response(404, json={})

    ft_client = FuelTrackClient(
        base_url="https://mock-fueltrack.local/api/v1",
        api_key="mock_key_do_not_expose",
        http_client=httpx.Client(transport=httpx.MockTransport(ft_handler)),
    )
    reset_fueltrack_client(ft_client)
    try:
        # 1. Signup & activate user
        signup = client.post(
            "/api/auth/signup",
            json={
                "account_type": "business",
                "email": "kyc.quote@hsotrading.com",
                "first_name": "Valeria",
                "last_name": "Nunez",
                "company": "Gulf Energy Corp",
                "website": "https://gulfenergy.example.com",
                "employee_count": "11-50",
                "country": "United States",
                "phone": "+18669545938",
            },
        )
        assert signup.status_code == 201
        msg = transport.messages[-1]
        text_body = next(
            part.get_payload(decode=True).decode("utf-8")
            for part in msg.walk()
            if part.get_content_type() == "text/plain"
        )
        act_token = parse_qs(urlparse(re.search(r"https?://[^\s<>\"']+", text_body).group(0)).query)["t"][0]
        act = client.post(f"/api/auth/activation?t={act_token}", json={"password": "StrongDeskPass2026"})
        assert act.status_code == 200
        headers = {"Authorization": f"Bearer {act.json()['access_token']}"}

        # 2. Submit KYC Express passport (valid minimal PNG magic bytes) -> syncs to Odoo + advances G0 -> G2
        fake_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
        b64_png = "data:image/png;base64," + base64.b64encode(fake_png).decode("ascii")
        kyc_resp = client.post(
            "/api/auth/kyc/submit",
            headers=headers,
            json={
                "document_type": "passport",
                "document_number": "P99887766",
                "full_name": "Valeria Nunez",
                "front_filename": "passport.png",
                "front_image_base64": b64_png,
            },
        )
        assert kyc_resp.status_code == 200
        kdata = kyc_resp.json()
        assert kdata["odoo_synced"] is True
        assert kdata["kyc_gate"] == "G2"
        assert kdata["odoo_attachment_ids"] == [301]
        assert state["partner_gate"] == "G2"
        assert len(state["gate_logs"]) == 1

        # 3. Submit FuelTrack Quote -> creates native hso.fueltrack.quote + CRM Opportunity
        q_resp = client.post(
            "/api/quotes/submit",
            headers=headers,
            json={
                "symbol": "CL=F",
                "market_mode": "physical",
                "side": "buy",
                "quantity": 5000,
                "incoterm": "FOB",
                "destination": "Houston Ship Channel",
                "notes": "Contrato spot Q1",
            },
        )
        assert q_resp.status_code == 201
        qdata = q_resp.json()
        assert qdata["synced_to_quote_model"] is True
        assert qdata["quote_ref"].startswith("FTQ-")
        assert qdata["odoo_quote_id"] == 701
        assert qdata["odoo_lead_id"] >= 601

        # 4. List My Quotes -> returns the submitted quote from Odoo CRM
        mine = client.get("/api/quotes/mine", headers=headers)
        assert mine.status_code == 200
        assert mine.json()["odoo_connected"] is True
        assert mine.json()["total"] == 1
    finally:
        reset_fueltrack_client(None)
        odoo_bridge.reset_odoo_metadata_cache()


