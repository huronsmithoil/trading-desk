"""Comprehensive unit & integration tests for HSO Trading Auth & Mailer (info@hsotrading.com)."""
from __future__ import annotations

import re
import sys
from email.mime.multipart import MIMEMultipart
from pathlib import Path
from typing import List
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

# Ensure backend/ is importable when pytest runs from repo root or backend/
_BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.auth.rate_limit import reset_rate_limits
from app.db.database import Base, get_db
from app.main import create_app
from app.services.mailer import HSOTradingMailer, get_mailer


class _CaptureMailerTransport:
    """In-memory SMTP transport capturing dispatched MIME messages."""

    def __init__(self) -> None:
        self.messages: List[MIMEMultipart] = []

    def __call__(self, msg: MIMEMultipart) -> None:
        self.messages.append(msg)


def _extract_email_parts(msg: MIMEMultipart) -> tuple[str, str]:
    text_part = ""
    html_part = ""
    for part in msg.walk():
        ctype = part.get_content_type()
        if ctype == "text/plain":
            text_part = part.get_payload(decode=True).decode("utf-8")
        elif ctype == "text/html":
            html_part = part.get_payload(decode=True).decode("utf-8")
    return text_part, html_part


def _extract_url_param(text: str, param_name: str) -> str:
    match = re.search(r"https?://[^\s<>\"']+", text)
    assert match, f"No URL found in email body: {text}"
    parsed = urlparse(match.group(0))
    values = parse_qs(parsed.query).get(param_name)
    assert values and values[0], f"Missing query parameter '{param_name}' in {match.group(0)}"
    return values[0]


@pytest.fixture()
def test_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    from app.config import settings as app_settings

    monkeypatch.setattr(app_settings, "ODOO_SYNC_ENABLED", False)
    reset_rate_limits()
    db_file = tmp_path / "test_hso_trading.db"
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

    transport = _CaptureMailerTransport()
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
        yield client, transport

    app.dependency_overrides.clear()
    engine.dispose()


def test_healthz_reports_hsotrading_and_official_sender(test_env):
    client, _ = test_env
    resp = client.get("/healthz")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["service"] == "HSO Trading API"
    assert data["email_sender"] == "info@hsotrading.com"


def test_natural_signup_zeroes_business_fields_and_sends_hsotrading_email(test_env):
    client, transport = test_env
    payload = {
        "account_type": "natural",
        "email": "Trader.Uno@Example.com",
        "first_name": "Andres",
        "last_name": "Flores",
        "company": "Should Be Stripped",
        "website": "https://stripped.example.com",
        "employee_count": "500+",
        "country": "United States",
        "phone": "+18669545938",
    }
    resp = client.post("/api/auth/signup", json=payload)
    assert resp.status_code == 201
    body = resp.json()
    assert body["email"] == "trader.uno@example.com"
    assert body["activation_required"] is True
    assert body["email_dispatched"] is True
    assert len(transport.messages) == 1

    msg = transport.messages[0]
    assert msg["From"] == "HSO Trading <info@hsotrading.com>"
    assert msg["Reply-To"] == "info@hsotrading.com"
    assert msg["To"] == "trader.uno@example.com"
    assert "HSO Trading" in msg["Subject"]
    assert "HSO Trade" not in msg["Subject"]

    text_body, html_body = _extract_email_parts(msg)
    for content in (text_body, html_body):
        assert "HSO Trading" in content
        assert "info@hsotrading.com" in content
        assert "HSO Trade" not in content
        assert "Beta" not in content

    # Duplicate signup rejected
    dup = client.post("/api/auth/signup", json=payload)
    assert dup.status_code == 400


def test_business_signup_requires_corporate_fields(test_env):
    client, _ = test_env
    bad_payload = {
        "account_type": "business",
        "email": "corp@example.com",
        "first_name": "Maria",
        "last_name": "Gomez",
        "country": "United States",
        "phone": "+16625055091",
    }
    resp = client.post("/api/auth/signup", json=bad_payload)
    assert resp.status_code == 422


def test_full_signup_resend_activate_login_refresh_logout_lifecycle(test_env):
    client, transport = test_env

    # 1. Signup Business user
    resp = client.post(
        "/api/auth/signup",
        json={
            "account_type": "business",
            "email": "ops@energycorp.com",
            "first_name": "Carlos",
            "last_name": "Mendez",
            "company": "Energy Corp LLC",
            "website": "energycorp.com",
            "employee_count": "11-50",
            "country": "United States",
            "phone": "+16625055091",
        },
    )
    assert resp.status_code == 201
    first_text, _ = _extract_email_parts(transport.messages[0])
    old_token = _extract_url_param(first_text, "t")

    # 2. Login rejected before email activation (returns 401 on unknown password to prevent enumeration)
    blocked_login = client.post(
        "/api/auth/login",
        json={"email": "ops@energycorp.com", "password": "AnyPassword123"},
    )
    assert blocked_login.status_code == 401

    # 3. Resend activation invalidates old token and dispatches new email
    resend = client.post("/api/auth/activation/resend", json={"email": "ops@energycorp.com"})
    assert resend.status_code == 200
    assert len(transport.messages) == 2
    second_text, _ = _extract_email_parts(transport.messages[1])
    new_token = _extract_url_param(second_text, "t")
    assert new_token != old_token

    # Old token is revoked
    old_check = client.get(f"/api/auth/activation?t={old_token}")
    assert old_check.status_code == 404

    # 4. Validate new token details & complete activation
    info_resp = client.get(f"/api/auth/activation?t={new_token}")
    assert info_resp.status_code == 200
    assert info_resp.json()["company"] == "Energy Corp LLC"

    act_resp = client.post(
        f"/api/auth/activation?t={new_token}",
        json={"password": "StrongPassword2026"},
    )
    assert act_resp.status_code == 200
    act_data = act_resp.json()
    assert act_data["ok"] is True
    assert act_data["access_token"]
    assert act_resp.cookies.get("hso_logged_in") == "1"

    # Token cannot be reused
    reuse = client.post(
        f"/api/auth/activation?t={new_token}",
        json={"password": "AnotherPassword2026"},
    )
    assert reuse.status_code == 404

    # 5. Session check & profile work with cookies or Bearer token
    sess = client.get("/api/auth/session-check")
    assert sess.status_code == 200
    assert sess.json()["authenticated"] is True

    # 6. Explicit logout clears hso_logged_in cookie and revokes session
    out = client.post("/api/auth/logout")
    assert out.status_code == 200
    assert out.cookies.get("hso_logged_in") in (None, "")

    sess_after_logout = client.get("/api/auth/session-check")
    assert sess_after_logout.status_code == 200
    assert sess_after_logout.json()["authenticated"] is False

    # 7. Fresh login with activated password
    bad_pw = client.post(
        "/api/auth/login",
        json={"email": "ops@energycorp.com", "password": "WrongPassword99"},
    )
    assert bad_pw.status_code == 401

    login_resp = client.post(
        "/api/auth/login",
        json={"email": "ops@energycorp.com", "password": "StrongPassword2026"},
    )
    assert login_resp.status_code == 200
    login_data = login_resp.json()
    assert login_resp.cookies.get("hso_logged_in") == "1"
    refresh_tok = login_data["refresh_token"]

    prof = client.get("/api/auth/profile", headers={"Authorization": f"Bearer {login_data['access_token']}"})
    assert prof.status_code == 200
    assert prof.json()["email"] == "ops@energycorp.com"
    assert prof.json()["website"] == "https://energycorp.com"

    # 8. Refresh rotation revokes previous refresh token
    ref_resp = client.post("/api/auth/refresh", json={"refresh_token": refresh_tok})
    assert ref_resp.status_code == 200
    assert ref_resp.json()["refresh_token"] != refresh_tok

    replay_ref = client.post("/api/auth/refresh", json={"refresh_token": refresh_tok})
    assert replay_ref.status_code == 401


def test_forgot_and_reset_password_revokes_prior_sessions(test_env):
    client, transport = test_env
    client.post(
        "/api/auth/signup",
        json={
            "account_type": "natural",
            "email": "reset.user@hsotrading.com",
            "first_name": "Lucia",
            "last_name": "Rojas",
            "country": "United States",
            "phone": "+18669545938",
        },
    )
    act_text, _ = _extract_email_parts(transport.messages[0])
    act_token = _extract_url_param(act_text, "t")
    client.post(f"/api/auth/activation?t={act_token}", json={"password": "InitialPass2026"})

    login_resp = client.post(
        "/api/auth/login",
        json={"email": "reset.user@hsotrading.com", "password": "InitialPass2026"},
    )
    old_refresh = login_resp.json()["refresh_token"]

    # Non-existent email returns identical neutral 200 response
    unknown = client.post("/api/auth/forgot-password", json={"email": "nobody@hsotrading.com"})
    assert unknown.status_code == 200
    assert len(transport.messages) == 1

    forgot = client.post("/api/auth/forgot-password", json={"email": "reset.user@hsotrading.com"})
    assert forgot.status_code == 200
    assert forgot.json() == unknown.json()
    assert len(transport.messages) == 2

    reset_msg = transport.messages[1]
    assert reset_msg["From"] == "HSO Trading <info@hsotrading.com>"
    reset_text, reset_html = _extract_email_parts(reset_msg)
    assert "HSO Trade" not in reset_html
    reset_token = _extract_url_param(reset_text, "token")

    reset_resp = client.post(
        "/api/auth/reset-password",
        json={
            "token": reset_token,
            "email": "reset.user@hsotrading.com",
            "password": "UpdatedPass2026",
        },
    )
    assert reset_resp.status_code == 200

    # Prior refresh token must be revoked after password reset
    revoked_ref = client.post("/api/auth/refresh", json={"refresh_token": old_refresh})
    assert revoked_ref.status_code == 401

    # Reset token cannot be reused
    reuse_reset = client.post(
        "/api/auth/reset-password",
        json={
            "token": reset_token,
            "email": "reset.user@hsotrading.com",
            "password": "UpdatedPass2027",
        },
    )
    assert reuse_reset.status_code == 400

    # New password works
    new_login = client.post(
        "/api/auth/login",
        json={"email": "reset.user@hsotrading.com", "password": "UpdatedPass2026"},
    )
    assert new_login.status_code == 200


def test_mailer_rejects_crlf_injection_and_escapes_html():
    from datetime import datetime, timedelta, timezone

    transport = _CaptureMailerTransport()
    mailer = HSOTradingMailer(transport=transport)
    exp = datetime.now(timezone.utc) + timedelta(hours=2)

    with pytest.raises(ValueError, match="CRLF"):
        mailer.send_activation_email(
            to_email="user@example.com\r\nBcc: evil@attacker.com",
            user_name="Attacker",
            activation_url="http://localhost:5173/activate?t=abc",
            expires_at=exp,
        )

    res = mailer.send_activation_email(
        to_email="safe@example.com",
        user_name="<script>alert(1)</script>",
        activation_url="http://localhost:5173/activate?t=validtoken12345678",
        expires_at=exp,
    )
    assert res["sent"] is True
    _, html_body = _extract_email_parts(transport.messages[0])
    assert "<script>" not in html_body
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html_body


def test_kyc_express_submit_and_magic_byte_validation(test_env):
    import base64

    client, transport = test_env
    client.post(
        "/api/auth/signup",
        json={
            "account_type": "natural",
            "email": "kyc.user@hsotrading.com",
            "first_name": "Diana",
            "last_name": "Loaiza",
            "country": "Colombia",
            "phone": "+573134568444",
        },
    )
    act_text, _ = _extract_email_parts(transport.messages[0])
    act_token = _extract_url_param(act_text, "t")
    act = client.post(f"/api/auth/activation?t={act_token}", json={"password": "KycPassword2026"})
    assert act.status_code == 200
    token = act.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Reject malicious non-image payload disguised as .png
    fake_b64 = base64.b64encode(b"<script>alert('xss')</script>").decode("ascii")
    png_b64 = base64.b64encode(
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    ).decode("ascii")

    bad_resp = client.post(
        "/api/auth/kyc/submit",
        headers=headers,
        json={
            "document_type": "dni",
            "front_filename": "fake.png",
            "front_image_base64": fake_b64,
            "back_filename": "back.png",
            "back_image_base64": png_b64,
        },
    )
    assert bad_resp.status_code == 400

    # 2. Missing back side for DNI is rejected
    no_back = client.post(
        "/api/auth/kyc/submit",
        headers=headers,
        json={
            "document_type": "dni",
            "front_filename": "front.png",
            "front_image_base64": png_b64,
        },
    )
    assert no_back.status_code == 400

    # 3. Valid 2-sided DNI submission succeeds and sets PENDING_REVIEW
    ok_resp = client.post(
        "/api/auth/kyc/submit",
        headers=headers,
        json={
            "document_type": "dni",
            "document_number": "3134568444",
            "full_name": "Diana Loaiza",
            "front_filename": "anverso.png",
            "front_image_base64": png_b64,
            "back_filename": "reverso.png",
            "back_image_base64": png_b64,
        },
    )
    assert ok_resp.status_code == 200
    data = ok_resp.json()
    assert data["ok"] is True
    assert data["kyc_status"] == "PENDING_REVIEW"
    assert len(data["front_sha256"]) == 64
    assert len(data["back_sha256"]) == 64

    st = client.get("/api/auth/kyc/status", headers=headers)
    assert st.status_code == 200
    st_data = st.json()
    assert st_data["has_submission"] is True
    assert st_data["kyc_status"] == "PENDING_REVIEW"
    assert st_data["document_number"] == "3134568444"
