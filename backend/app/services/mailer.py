"""Unified HSO Trading Mailer (info@hsotrading.com) with strict security & timeouts."""
from __future__ import annotations

import html
import logging
import smtplib
import ssl
import time
from datetime import datetime, timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Callable, Optional

from app.config import settings

logger = logging.getLogger("app.mailer")


def _assert_no_crlf(value: str, field_name: str) -> str:
    if "\r" in value or "\n" in value:
        raise ValueError(f"CRLF header injection detected in {field_name}.")
    return value.strip()


def _format_utc(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _default_smtp_transport(msg: MIMEMultipart) -> None:
    """Deliver email via SMTP using explicit timeout, TLS context, and credentials from settings."""
    timeout = settings.SMTP_TIMEOUT_SECONDS
    context = ssl.create_default_context()
    if settings.SMTP_SSL:
        with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=timeout, context=context) as server:
            if settings.SMTP_USER and settings.SMTP_PASSWORD:
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=timeout) as server:
        server.ehlo()
        if settings.SMTP_TLS:
            server.starttls(context=context)
            server.ehlo()
        if settings.SMTP_USER and settings.SMTP_PASSWORD:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(msg)


class HSOTradingMailer:
    """Single institutional mailer sending all verification & recovery emails via info@hsotrading.com."""

    def __init__(self, transport: Optional[Callable[[MIMEMultipart], None]] = None) -> None:
        self._transport = transport

    def _deliver_with_backoff(self, msg: MIMEMultipart, dev_url: str | None = None) -> dict:
        if self._transport is None and not settings.SMTP_PASSWORD:
            if settings.DEBUG:
                logger.info(
                    "Local dev email captured (SMTP_PASSWORD empty) | From=%s | To=%s | Subject=%s | URL=%s",
                    msg["From"],
                    msg["To"],
                    msg["Subject"],
                    dev_url or "-",
                )
                return {"sent": False, "dev_captured": True, "from": msg["From"]}
            logger.error("SMTP_PASSWORD is not configured in non-debug mode.")
            return {"sent": False, "dev_captured": False, "from": msg["From"]}

        sender_fn = self._transport or _default_smtp_transport
        delays = (0.2, 0.6)
        last_exc: Exception | None = None
        for attempt in range(len(delays) + 1):
            try:
                sender_fn(msg)
                return {"sent": True, "dev_captured": False, "from": msg["From"]}
            except (smtplib.SMTPServerDisconnected, smtplib.SMTPConnectError, TimeoutError, OSError) as exc:
                last_exc = exc
                if attempt < len(delays):
                    time.sleep(delays[attempt])
                    continue
                break
            except Exception as exc:
                last_exc = exc
                break

        logger.error("Failed to send email via %s to %s: %s", msg["From"], msg["To"], last_exc)
        return {"sent": False, "dev_captured": False, "from": msg["From"], "error": str(last_exc)}

    def _build_message(self, to_email: str, subject: str, text_body: str, html_body: str) -> MIMEMultipart:
        clean_to = _assert_no_crlf(to_email, "to_email")
        clean_subject = _assert_no_crlf(subject, "subject")
        clean_from = _assert_no_crlf(settings.EMAIL_SENDER, "EMAIL_SENDER")

        msg = MIMEMultipart("alternative")
        msg["Subject"] = clean_subject
        msg["From"] = clean_from
        msg["To"] = clean_to
        msg["Reply-To"] = "info@hsotrading.com"
        msg.attach(MIMEText(text_body, "plain", "utf-8"))
        msg.attach(MIMEText(html_body, "html", "utf-8"))
        return msg

    def send_activation_email(
        self,
        to_email: str,
        user_name: str,
        activation_url: str,
        expires_at: datetime,
    ) -> dict:
        """Send account verification & password setup email from info@hsotrading.com."""
        safe_name = html.escape((user_name or "Client").strip())
        safe_url = html.escape(_assert_no_crlf(activation_url, "activation_url"), quote=True)
        expires_str = _format_utc(expires_at)

        subject = "Welcome to HSO Trading — Verify your account"
        html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:32px 16px;background-color:#f1f5f9;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;padding:36px;border:1px solid #e2e8f0;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
    <div style="text-align:center;margin-bottom:28px;">
      <div style="font-size:28px;font-weight:800;letter-spacing:-0.02em;color:#0f172a;">
        HSO <span style="color:#dc2626;">Trading</span>
      </div>
      <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.14em;color:#64748b;margin-top:4px;">
        Institutional Physical Energy Desk
      </div>
    </div>
    <h1 style="font-size:22px;margin:0 0 16px;color:#0f172a;text-align:center;">Verify Your Account</h1>
    <p style="font-size:15px;line-height:1.6;margin:0 0 14px;">Hello <strong>{safe_name}</strong>,</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#334155;">
      Thank you for registering with <strong>HSO Trading</strong>. To confirm your email address and configure your access password, click the button below:
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="{safe_url}" style="display:inline-block;padding:14px 30px;background-color:#dc2626;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:700;font-size:15px;">
        Activate My Account
      </a>
    </div>
    <p style="font-size:13px;color:#64748b;text-align:center;margin:0 0 18px;">
      This verification link expires on <strong>{expires_str}</strong>.
    </p>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px;font-size:12px;color:#475569;word-break:break-all;">
      If the button does not work, copy and paste this link:<br>
      <a href="{safe_url}" style="color:#0f172a;">{safe_url}</a>
    </div>
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:28px 0 18px;">
    <p style="font-size:12px;color:#64748b;text-align:center;margin:0;">
      Sent from <strong>info@hsotrading.com</strong> &bull; &copy; 2026 HSO Trading. All rights reserved.
    </p>
  </div>
</body>
</html>"""

        text_body = (
            f"Welcome to HSO Trading!\n\n"
            f"Hello {(user_name or 'Client').strip()},\n\n"
            f"Verify your email and configure your password using the link below:\n"
            f"{activation_url}\n\n"
            f"This verification link expires on {expires_str}.\n\n"
            f"If you did not request this account, please ignore this message.\n"
            f"-- HSO Trading (info@hsotrading.com)"
        )
        msg = self._build_message(to_email, subject, text_body, html_body)
        return self._deliver_with_backoff(msg, dev_url=activation_url)

    def send_password_reset_email(
        self,
        to_email: str,
        reset_url: str,
        expires_at: datetime,
    ) -> dict:
        """Send password recovery email from info@hsotrading.com."""
        safe_url = html.escape(_assert_no_crlf(reset_url, "reset_url"), quote=True)
        expires_str = _format_utc(expires_at)

        subject = "HSO Trading — Password Reset Request"
        html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:32px 16px;background-color:#f1f5f9;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;padding:36px;border:1px solid #e2e8f0;">
    <div style="text-align:center;margin-bottom:24px;">
      <div style="font-size:28px;font-weight:800;color:#0f172a;">
        HSO <span style="color:#dc2626;">Trading</span>
      </div>
    </div>
    <h1 style="font-size:20px;margin:0 0 16px;color:#0f172a;text-align:center;">Password Reset</h1>
    <p style="font-size:15px;line-height:1.6;color:#334155;">
      We received a request to reset the password for your <strong>HSO Trading</strong> account.
    </p>
    <div style="text-align:center;margin:26px 0;">
      <a href="{safe_url}" style="display:inline-block;padding:14px 28px;background-color:#dc2626;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:700;font-size:15px;">
        Reset Password
      </a>
    </div>
    <p style="font-size:13px;color:#64748b;text-align:center;">
      This link expires on <strong>{expires_str}</strong>. If you did not request a reset, ignore this email.
    </p>
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 16px;">
    <p style="font-size:12px;color:#64748b;text-align:center;margin:0;">
      Sent from <strong>info@hsotrading.com</strong> &bull; &copy; 2026 HSO Trading.
    </p>
  </div>
</body>
</html>"""

        text_body = (
            f"HSO Trading — Password Reset Request\n\n"
            f"Reset your password using the link below (expires {expires_str}):\n"
            f"{reset_url}\n\n"
            f"If you did not request this, ignore this email.\n"
            f"-- HSO Trading (info@hsotrading.com)"
        )
        msg = self._build_message(to_email, subject, text_body, html_body)
        return self._deliver_with_backoff(msg, dev_url=reset_url)


_default_mailer = HSOTradingMailer()


def get_mailer() -> HSOTradingMailer:
    """FastAPI dependency returning the active HSOTradingMailer instance."""
    return _default_mailer
