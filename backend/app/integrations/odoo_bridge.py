"""Puente bidireccional entre trading-desk-develop (FastAPI) y Odoo 19 (CRM, Helpdesk, KYC Gates y SSO Bridge)."""
from __future__ import annotations

import hashlib
import hmac
import html
import json
import logging
import secrets
import threading
import time
from typing import Any

import httpx

from app.config import settings

logger = logging.getLogger("app.integrations.odoo_bridge")

ENABLED_GATES = {"G5", "G6"}

_META_LOCK = threading.Lock()
_META_CACHE: dict[str, Any] = {"expires_at": 0.0, "data": None}
_META_TTL_SECONDS = 300.0


def reset_odoo_metadata_cache() -> None:
    """Limpia la caché en RAM de IDs de equipos, etiquetas y campos de Odoo (útil en tests)."""
    with _META_LOCK:
        _META_CACHE["expires_at"] = 0.0
        _META_CACHE["data"] = None


def is_odoo_configured() -> bool:
    """True cuando ODOO_URL, ODOO_DB y ODOO_API_KEY están configurados."""
    return bool(settings.ODOO_URL and settings.ODOO_DB and settings.ODOO_API_KEY)


def compute_hmac_hex(secret: str, payload: bytes) -> str:
    """Calcula firma HMAC-SHA256 hexagonal."""
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def verify_hmac_hex(secret: str, payload: bytes, signature: str) -> bool:
    """Verifica firma HMAC-SHA256 en tiempo constante."""
    if not secret or not signature:
        return False
    expected = compute_hmac_hex(secret, payload)
    return hmac.compare_digest(expected, signature.strip())


def gate_to_kyc_status(gate: str) -> str:
    """Traduce compuerta Odoo G0-G7 al estatus kyc_status usado por el Dashboard React."""
    clean = (gate or "G0").upper()
    if clean in ENABLED_GATES:
        return "APPROVED"
    if clean == "G7":
        return "REVOKED"
    return "UNVERIFIED"


def is_observer_gate(gate: str) -> bool:
    """True cuando la contraparte aún no tiene habilitado el Trade Desk (solo G5/G6 habilitan)."""
    return (gate or "G0").upper() not in ENABLED_GATES


def odoo_json2_call(model: str, method: str, payload: dict[str, Any], timeout: float = 12.0) -> Any:
    """Ejecuta una llamada autenticada contra la API /json/2/ de Odoo 19."""
    if not is_odoo_configured():
        raise RuntimeError("Odoo 19 bridge is not configured (missing ODOO_URL, ODOO_DB or ODOO_API_KEY).")
    url = f"{settings.ODOO_URL.rstrip('/')}/json/2/{model}/{method}"
    headers = {
        "Authorization": f"Bearer {settings.ODOO_API_KEY}",
        "Content-Type": "application/json",
        "X-Odoo-Database": settings.ODOO_DB,
    }
    with httpx.Client(timeout=timeout) as client:
        resp = client.post(url, json=payload, headers=headers)
        resp.raise_for_status()
        return resp.json()


def _get_odoo_routing_metadata() -> dict[str, Any]:
    """Descubre y cachea IDs de equipos CRM/Helpdesk, etiquetas y campos custom disponibles en Odoo."""
    now = time.monotonic()
    with _META_LOCK:
        if _META_CACHE["data"] is not None and _META_CACHE["expires_at"] > now:
            return _META_CACHE["data"]

    meta: dict[str, Any] = {
        "crm_team_id": None,
        "crm_tags": {},
        "crm_lead_fields": set(),
        "helpdesk_teams": {},
        "helpdesk_tags": {},
        "ticket_fields": set(),
        "has_fueltrack_quote_model": False,
        "has_kyc_gate_log": False,
        "partner_fields": set(),
    }
    try:
        crm_teams = odoo_json2_call(
            "crm.team",
            "search_read",
            {"domain": [], "fields": ["id", "name"], "limit": 50},
        )
        preferred_crm = ("Trade Desk Form", "Trade Form", "HSO Trade Form", "HSO Trading", "Sales")
        by_crm_name = {str(r["name"]).strip().lower(): int(r["id"]) for r in crm_teams}
        for cand in preferred_crm:
            if cand.lower() in by_crm_name:
                meta["crm_team_id"] = by_crm_name[cand.lower()]
                break

        crm_tags = odoo_json2_call("crm.tag", "search_read", {"domain": [], "fields": ["id", "name"], "limit": 100})
        meta["crm_tags"] = {str(t["name"]).strip().lower(): int(t["id"]) for t in crm_tags}

        lead_flds = odoo_json2_call(
            "ir.model.fields",
            "search_read",
            {"domain": [["model", "=", "crm.lead"]], "fields": ["name"], "limit": 400},
        )
        meta["crm_lead_fields"] = {str(f["name"]) for f in lead_flds}

        hd_teams = odoo_json2_call(
            "helpdesk.team",
            "search_read",
            {"domain": [], "fields": ["id", "name"], "limit": 50},
        )
        meta["helpdesk_teams"] = {str(t["name"]).strip().lower(): int(t["id"]) for t in hd_teams}

        hd_tags = odoo_json2_call("helpdesk.tag", "search_read", {"domain": [], "fields": ["id", "name"], "limit": 100})
        meta["helpdesk_tags"] = {str(t["name"]).strip().lower(): int(t["id"]) for t in hd_tags}

        tk_flds = odoo_json2_call(
            "ir.model.fields",
            "search_read",
            {"domain": [["model", "=", "helpdesk.ticket"]], "fields": ["name"], "limit": 400},
        )
        meta["ticket_fields"] = {str(f["name"]) for f in tk_flds}

        extra_models = odoo_json2_call(
            "ir.model",
            "search_read",
            {"domain": [["model", "in", ["hso.fueltrack.quote", "hso.kyc.gate.log"]]], "fields": ["model"], "limit": 10},
        )
        extra_set = {str(m["model"]) for m in extra_models}
        meta["has_fueltrack_quote_model"] = "hso.fueltrack.quote" in extra_set
        meta["has_kyc_gate_log"] = "hso.kyc.gate.log" in extra_set

        p_flds = odoo_json2_call(
            "ir.model.fields",
            "search_read",
            {"domain": [["model", "=", "res.partner"], ["name", "ilike", "hso_"]], "fields": ["name"], "limit": 50},
        )
        meta["partner_fields"] = {str(f["name"]) for f in p_flds}
    except Exception as exc:
        logger.warning("No se pudo cargar metadata de ruteo Odoo (se usarán valores base): %s", exc)

    with _META_LOCK:
        _META_CACHE["data"] = meta
        _META_CACHE["expires_at"] = now + _META_TTL_SECONDS
    return meta


def ensure_odoo_partner(
    *,
    email: str,
    full_name: str,
    company: str | None = None,
    phone: str | None = None,
    website: str | None = None,
    is_company: bool = False,
) -> tuple[int, str]:
    """Busca o crea un res.partner por email y devuelve (partner_id, kyc_gate)."""
    clean_email = email.strip().lower()
    existing = odoo_json2_call(
        "res.partner",
        "search_read",
        {
            "domain": [["email", "=ilike", clean_email]],
            "fields": ["id", "name", "email", "phone"],
            "limit": 1,
        },
    )
    if existing:
        pid = int(existing[0]["id"])
        gate = fetch_partner_kyc_gate(pid) or "G0"
        return pid, gate

    partner_vals: dict[str, Any] = {
        "name": (company or full_name or clean_email).strip(),
        "email": clean_email,
        "phone": (phone or "").strip() or False,
        "website": (website or "").strip() or False,
        "is_company": bool(is_company),
    }
    created = odoo_json2_call("res.partner", "create", {"vals_list": [partner_vals]})
    pid = int(created[0] if isinstance(created, list) else created)
    return pid, "G0"


def sync_signup_to_odoo(user: Any) -> tuple[str | None, str | None, str]:
    """Crea/vincula res.partner y crm.lead en Odoo 19 al registrarse un usuario (sin duplicar en Helpdesk)."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        return None, None, getattr(user, "kyc_gate", "G0") or "G0"

    try:
        full_name = " ".join(p for p in [user.first_name, user.last_name] if p).strip() or user.email
        partner_id, kyc_gate = ensure_odoo_partner(
            email=user.email,
            full_name=full_name,
            company=user.company,
            phone=user.phone,
            website=user.website,
            is_company=(user.account_type == "business"),
        )

        existing_leads = odoo_json2_call(
            "crm.lead",
            "search_read",
            {"domain": [["email_from", "=ilike", user.email]], "fields": ["id"], "limit": 1},
        )
        if existing_leads:
            lead_id = int(existing_leads[0]["id"])
        else:
            meta = _get_odoo_routing_metadata()
            lead_fields = meta["crm_lead_fields"]
            lead_vals: dict[str, Any] = {
                "name": f"Trade Desk Onboarding · {user.company or full_name}",
                "partner_id": partner_id,
                "contact_name": full_name,
                "partner_name": user.company or False,
                "email_from": user.email,
                "phone": user.phone or False,
            }
            if meta["crm_team_id"]:
                lead_vals["team_id"] = meta["crm_team_id"]
            tag_ids = [
                meta["crm_tags"][t]
                for t in ("trading desk", "onboarding")
                if t in meta["crm_tags"]
            ]
            if tag_ids and "tag_ids" in lead_fields:
                lead_vals["tag_ids"] = [[6, 0, tag_ids]]
            if "hso_consent_accepted" in lead_fields:
                lead_vals["hso_consent_accepted"] = True
            if "hso_consent_source" in lead_fields:
                lead_vals["hso_consent_source"] = "trading_desk_signup"
            if "hso_counterparty_role" in lead_fields:
                lead_vals["hso_counterparty_role"] = "buyer"

            created_l = odoo_json2_call("crm.lead", "create", {"vals_list": [lead_vals]})
            lead_id = int(created_l[0] if isinstance(created_l, list) else created_l)

        return str(partner_id), str(lead_id), kyc_gate
    except Exception as exc:
        logger.warning("Sincronización con Odoo 19 omitida para %s: %s", user.email, exc)
        return None, None, getattr(user, "kyc_gate", "G0") or "G0"


def create_odoo_crm_inquiry(
    *,
    full_name: str,
    email: str,
    subject: str,
    message: str,
    company: str | None = None,
    phone: str | None = None,
    counterparty_role: str = "buyer",
    context_url: str | None = None,
    existing_partner_id: str | int | None = None,
) -> dict[str, Any]:
    """Registra una consulta comercial exclusivamente en crm.lead (evitando la duplicación en Helpdesk)."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        raise RuntimeError("Odoo CRM integration is currently disabled or unconfigured.")

    clean_email = email.strip().lower()
    if existing_partner_id and str(existing_partner_id).isdigit():
        partner_id = int(existing_partner_id)
    else:
        partner_id, _ = ensure_odoo_partner(
            email=clean_email,
            full_name=full_name,
            company=company,
            phone=phone,
            is_company=bool(company),
        )

    meta = _get_odoo_routing_metadata()
    lead_fields = meta["crm_lead_fields"]
    safe_name = html.escape(full_name.strip())
    safe_comp = html.escape((company or "N/A").strip())
    safe_phone = html.escape((phone or "-").strip())
    safe_email = html.escape(clean_email)
    safe_role = html.escape(counterparty_role.strip())
    safe_ctx = html.escape((context_url or "").strip())
    safe_msg = html.escape(message.strip()).replace("\n", "<br/>")

    desc_html = (
        f"<p><strong>Origen:</strong> HSO Trading Desk · Formulario Comercial</p>"
        f"<p><strong>Contacto:</strong> {safe_name}<br/>"
        f"<strong>Empresa:</strong> {safe_comp}<br/>"
        f"<strong>Email:</strong> {safe_email}<br/>"
        f"<strong>Teléfono:</strong> {safe_phone}<br/>"
        f"<strong>Perfil:</strong> {safe_role}"
        + (f"<br/><strong>Context URL:</strong> {safe_ctx}" if safe_ctx else "")
        + f"</p><hr/><p>{safe_msg}</p>"
    )

    lead_vals: dict[str, Any] = {
        "name": f"HSO Trading Desk · {subject.strip()}",
        "type": "lead" if "type" in lead_fields else "opportunity",
        "partner_id": partner_id,
        "contact_name": full_name.strip(),
        "partner_name": (company or "").strip() or False,
        "email_from": clean_email,
        "phone": (phone or "").strip() or False,
        "description": desc_html,
    }
    if meta["crm_team_id"]:
        lead_vals["team_id"] = meta["crm_team_id"]

    tag_ids = [
        meta["crm_tags"][t]
        for t in ("trading desk", "contact form")
        if t in meta["crm_tags"]
    ]
    if tag_ids and "tag_ids" in lead_fields:
        lead_vals["tag_ids"] = [[6, 0, tag_ids]]
    if "hso_consent_accepted" in lead_fields:
        lead_vals["hso_consent_accepted"] = True
    if "hso_consent_source" in lead_fields:
        lead_vals["hso_consent_source"] = "trading_desk_contact"
    if "hso_counterparty_role" in lead_fields and counterparty_role in ("buyer", "seller", "both", "broker"):
        lead_vals["hso_counterparty_role"] = counterparty_role

    created = odoo_json2_call("crm.lead", "create", {"vals_list": [lead_vals]})
    lead_id = int(created[0] if isinstance(created, list) else created)
    return {"lead_id": lead_id, "partner_id": partner_id, "team_id": meta["crm_team_id"]}


def create_odoo_support_ticket(
    *,
    full_name: str,
    email: str,
    subject: str,
    message: str,
    category: str = "question",
    priority: str = "1",
    company: str | None = None,
    phone: str | None = None,
    context_url: str | None = None,
    existing_partner_id: str | int | None = None,
    team_preference: str = "external support",
    rating: int | None = None,
) -> dict[str, Any]:
    """Crea un helpdesk.ticket estructurado en Odoo 19 poblando campos custom y etiquetas."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        raise RuntimeError("Odoo Helpdesk integration is currently disabled or unconfigured.")

    clean_email = email.strip().lower()
    if existing_partner_id and str(existing_partner_id).isdigit():
        partner_id = int(existing_partner_id)
    else:
        partner_id, _ = ensure_odoo_partner(
            email=clean_email,
            full_name=full_name,
            company=company,
            phone=phone,
            is_company=bool(company),
        )

    meta = _get_odoo_routing_metadata()
    ticket_fields = meta["ticket_fields"]
    hd_teams = meta["helpdesk_teams"]

    team_id = (
        hd_teams.get(team_preference.lower())
        or hd_teams.get("external support")
        or hd_teams.get("customer care")
    )

    clean_cat = category.strip().lower()
    cat_tag_map = {
        "feedback": "feedback",
        "complaint": "complaint",
        "question": "question",
        "technical": "technical",
        "kyc": "kyc",
    }
    tag_names = ["trading desk"]
    if clean_cat in cat_tag_map:
        tag_names.append(cat_tag_map[clean_cat])
    tag_ids = [meta["helpdesk_tags"][t] for t in tag_names if t in meta["helpdesk_tags"]]

    safe_name = html.escape(full_name.strip())
    safe_comp = html.escape((company or "N/A").strip())
    safe_phone = html.escape((phone or "-").strip())
    safe_email = html.escape(clean_email)
    safe_ctx = html.escape((context_url or "").strip())
    safe_msg = html.escape(message.strip()).replace("\n", "<br/>")
    rating_line = f"<br/><strong>Calificación:</strong> {int(rating)}/5" if rating is not None else ""

    desc_html = (
        f"<p><strong>Nombre:</strong> {safe_name}<br/>"
        f"<strong>Empresa:</strong> {safe_comp}<br/>"
        f"<strong>Email:</strong> {safe_email}<br/>"
        f"<strong>Teléfono:</strong> {safe_phone}<br/>"
        f"<strong>Categoría:</strong> {html.escape(clean_cat.upper())}"
        f"{rating_line}"
        + (f"<br/><strong>Context URL:</strong> {safe_ctx}" if safe_ctx else "")
        + f"</p><hr/><p>{safe_msg}</p>"
    )

    clean_prio = priority if priority in ("0", "1", "2", "3") else "1"
    ticket_vals: dict[str, Any] = {
        "name": f"[{clean_cat.upper()}] {subject.strip()} — {full_name.strip()}",
        "partner_id": partner_id,
        "description": desc_html,
    }
    if team_id:
        ticket_vals["team_id"] = team_id
    if "partner_name" in ticket_fields:
        ticket_vals["partner_name"] = full_name.strip()
    if "partner_email" in ticket_fields:
        ticket_vals["partner_email"] = clean_email
    if "priority" in ticket_fields:
        ticket_vals["priority"] = clean_prio
    if tag_ids and "tag_ids" in ticket_fields:
        ticket_vals["tag_ids"] = [[6, 0, tag_ids]]

    # Populate structured custom fields when available in Odoo
    if "x_company" in ticket_fields and company:
        ticket_vals["x_company"] = company.strip()
    if "x_phone" in ticket_fields and phone:
        ticket_vals["x_phone"] = phone.strip()
    if "x_question" in ticket_fields:
        ticket_vals["x_question"] = message.strip()
    if "x_context_url" in ticket_fields and context_url:
        ticket_vals["x_context_url"] = context_url.strip()[:250]
    if "x_category" in ticket_fields:
        ticket_vals["x_category"] = clean_cat

    created = odoo_json2_call("helpdesk.ticket", "create", {"vals_list": [ticket_vals]})
    ticket_id = int(created[0] if isinstance(created, list) else created)

    read_fields = [f for f in ("id", "ticket_ref", "name", "stage_id", "team_id", "create_date") if f in ticket_fields or f in ("id", "name")]
    rows = odoo_json2_call(
        "helpdesk.ticket",
        "search_read",
        {"domain": [["id", "=", ticket_id]], "fields": read_fields, "limit": 1},
    )
    row = rows[0] if rows else {"id": ticket_id, "name": ticket_vals["name"]}
    stage_name = row["stage_id"][1] if isinstance(row.get("stage_id"), list) and len(row["stage_id"]) > 1 else "New"
    team_name = row["team_id"][1] if isinstance(row.get("team_id"), list) and len(row["team_id"]) > 1 else "External Support"
    return {
        "ticket_id": ticket_id,
        "ticket_ref": str(row.get("ticket_ref") or f"{ticket_id:05d}"),
        "subject": subject.strip(),
        "category": clean_cat,
        "stage": stage_name,
        "team": team_name,
        "partner_id": partner_id,
        "created_at": str(row.get("create_date") or ""),
    }


def list_odoo_user_tickets(
    *,
    email: str,
    partner_id: str | int | None = None,
    limit: int = 25,
) -> list[dict[str, Any]]:
    """Lista los tickets de soporte en Odoo asociados al usuario autenticado."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        return []

    meta = _get_odoo_routing_metadata()
    ticket_fields = meta["ticket_fields"]
    clean_email = email.strip().lower()

    if partner_id and str(partner_id).isdigit() and "partner_email" in ticket_fields:
        domain: list[Any] = ["|", ["partner_id", "=", int(partner_id)], ["partner_email", "=ilike", clean_email]]
    elif partner_id and str(partner_id).isdigit():
        domain = [["partner_id", "=", int(partner_id)]]
    elif "partner_email" in ticket_fields:
        domain = [["partner_email", "=ilike", clean_email]]
    else:
        return []

    wanted = [
        f
        for f in ("id", "ticket_ref", "name", "stage_id", "team_id", "priority", "create_date", "x_category", "x_context_url", "x_question")
        if f in ticket_fields or f in ("id", "name", "create_date")
    ]
    rows = odoo_json2_call(
        "helpdesk.ticket",
        "search_read",
        {
            "domain": domain,
            "fields": wanted,
            "limit": max(1, min(limit, 50)),
            "order": "id desc",
        },
    )
    items: list[dict[str, Any]] = []
    for r in rows:
        stage_name = r["stage_id"][1] if isinstance(r.get("stage_id"), list) and len(r["stage_id"]) > 1 else "New"
        team_name = r["team_id"][1] if isinstance(r.get("team_id"), list) and len(r["team_id"]) > 1 else "Support"
        items.append(
            {
                "ticket_id": int(r["id"]),
                "ticket_ref": str(r.get("ticket_ref") or f"{int(r['id']):05d}"),
                "name": str(r.get("name") or ""),
                "category": str(r.get("x_category") or "question"),
                "stage": stage_name,
                "team": team_name,
                "priority": str(r.get("priority") or "1"),
                "context_url": str(r.get("x_context_url") or "") or None,
                "question_preview": str(r.get("x_question") or "")[:240] or None,
                "created_at": str(r.get("create_date") or ""),
            }
        )
    return items


def fetch_partner_kyc_gate(partner_id: str | int) -> str | None:
    """Consulta la compuerta hso_kyc_gate vigente en res.partner de Odoo 19."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        return None
    try:
        rows = odoo_json2_call(
            "res.partner",
            "search_read",
            {"domain": [["id", "=", int(partner_id)]], "fields": ["hso_kyc_gate", "hso_kyc_is_desk_enabled"], "limit": 1},
        )
        if rows:
            return str(rows[0].get("hso_kyc_gate") or "G0")
    except Exception as exc:
        logger.warning("No se pudo consultar KYC en Odoo para partner %s: %s", partner_id, exc)
    return None


def exchange_odoo_sso_code(code: str) -> dict[str, Any]:
    """Canjea un código SSO de un solo uso (30 s) contra Odoo hso_desk_bridge."""
    if not settings.ODOO_URL or not settings.ODOO_BRIDGE_HMAC_SECRET:
        raise RuntimeError("Odoo SSO bridge URL or HMAC secret not configured.")

    raw_payload = json.dumps({"code": code, "nonce": secrets.token_hex(8)}).encode("utf-8")
    sig = compute_hmac_hex(settings.ODOO_BRIDGE_HMAC_SECRET, raw_payload)
    url = f"{settings.ODOO_URL.rstrip('/')}/hso/desk/bridge/exchange"
    with httpx.Client(timeout=8.0) as client:
        resp = client.post(
            url,
            content=raw_payload,
            headers={"Content-Type": "application/json", "X-HSO-Signature": sig},
        )
        resp.raise_for_status()
        return resp.json()


def _strip_data_uri_base64(raw_b64: str) -> str:
    payload = (raw_b64 or "").strip()
    if payload.startswith("data:") and "," in payload:
        _, _, payload = payload.partition(",")
    return payload.strip()


def sync_kyc_submission_to_odoo(
    *,
    user: Any,
    document_type: str,
    document_number: str | None,
    full_name: str | None,
    front_filename: str,
    front_mime: str,
    front_sha256: str,
    front_image_base64: str,
    back_filename: str | None = None,
    back_mime: str | None = None,
    back_sha256: str | None = None,
    back_image_base64: str | None = None,
) -> dict[str, Any]:
    """Sincroniza expediente KYC Express con Odoo 19 (ir.attachment, chatter y compuerta G0/G1 -> G2)."""
    current_local_gate = (getattr(user, "kyc_gate", "G0") or "G0").upper()
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        return {
            "odoo_synced": False,
            "partner_id": getattr(user, "odoo_partner_id", None),
            "kyc_gate": current_local_gate,
            "attachment_ids": [],
        }

    try:
        resolved_name = (
            (full_name or "").strip()
            or " ".join(p for p in [user.first_name, user.last_name] if p).strip()
            or user.email
        )
        if user.odoo_partner_id and str(user.odoo_partner_id).isdigit():
            partner_id = int(user.odoo_partner_id)
            remote_gate = fetch_partner_kyc_gate(partner_id) or current_local_gate
        else:
            partner_id, remote_gate = ensure_odoo_partner(
                email=user.email,
                full_name=resolved_name,
                company=user.company,
                phone=user.phone,
                website=user.website,
                is_company=(user.account_type == "business"),
            )

        meta = _get_odoo_routing_metadata()
        attachment_ids: list[int] = []

        front_att = odoo_json2_call(
            "ir.attachment",
            "create",
            {
                "vals_list": [
                    {
                        "name": f"KYC_{document_type.upper()}_FRONT_{front_filename}"[:180],
                        "type": "binary",
                        "datas": _strip_data_uri_base64(front_image_base64),
                        "res_model": "res.partner",
                        "res_id": partner_id,
                        "mimetype": front_mime,
                    }
                ]
            },
        )
        attachment_ids.append(int(front_att[0] if isinstance(front_att, list) else front_att))

        if back_image_base64 and back_filename:
            back_att = odoo_json2_call(
                "ir.attachment",
                "create",
                {
                    "vals_list": [
                        {
                            "name": f"KYC_{document_type.upper()}_BACK_{back_filename}"[:180],
                            "type": "binary",
                            "datas": _strip_data_uri_base64(back_image_base64),
                            "res_model": "res.partner",
                            "res_id": partner_id,
                            "mimetype": back_mime or "application/octet-stream",
                        }
                    ]
                },
            )
            attachment_ids.append(int(back_att[0] if isinstance(back_att, list) else back_att))

        safe_doc_type = html.escape(document_type.upper())
        safe_doc_num = html.escape((document_number or "N/A").strip())
        safe_full = html.escape(resolved_name)
        safe_front = html.escape(front_filename)
        back_html = (
            f"<br/><strong>Reverso:</strong> {html.escape(back_filename)} "
            f"(<code>{html.escape((back_sha256 or '')[:16])}…</code>)"
            if back_filename
            else ""
        )
        audit_html = (
            f"<p><strong>KYC Express recibido desde HSO Trading Desk</strong></p>"
            f"<p><strong>Titular:</strong> {safe_full}<br/>"
            f"<strong>Documento:</strong> {safe_doc_type} · Nº {safe_doc_num}<br/>"
            f"<strong>Anverso:</strong> {safe_front} (<code>{html.escape(front_sha256[:16])}…</code>)"
            f"{back_html}<br/>"
            f"<strong>Adjuntos en Odoo:</strong> {', '.join(f'#{a}' for a in attachment_ids)}</p>"
        )
        odoo_json2_call(
            "mail.message",
            "create",
            {
                "vals_list": [
                    {
                        "model": "res.partner",
                        "res_id": partner_id,
                        "message_type": "comment",
                        "body": audit_html,
                        "attachment_ids": [[6, 0, attachment_ids]],
                    }
                ]
            },
        )

        # Advance G0/G1 -> G2 (Due Diligence / Screening) without downgrading G5/G6 or overriding G7
        final_gate = (remote_gate or "G0").upper()
        if final_gate in ("G0", "G1") and "hso_kyc_gate" in meta["partner_fields"]:
            prev_gate = final_gate
            odoo_json2_call(
                "res.partner",
                "write",
                {"ids": [partner_id], "vals": {"hso_kyc_gate": "G2"}},
            )
            final_gate = "G2"
            if user.odoo_lead_id and str(user.odoo_lead_id).isdigit() and "hso_kyc_gate" in meta["crm_lead_fields"]:
                odoo_json2_call(
                    "crm.lead",
                    "write",
                    {"ids": [int(user.odoo_lead_id)], "vals": {"hso_kyc_gate": "G2"}},
                )
            if meta["has_kyc_gate_log"]:
                odoo_json2_call(
                    "hso.kyc.gate.log",
                    "create",
                    {
                        "vals_list": [
                            {
                                "partner_id": partner_id,
                                "lead_id": int(user.odoo_lead_id) if (user.odoo_lead_id and str(user.odoo_lead_id).isdigit()) else False,
                                "company_id": 1,
                                "from_gate": prev_gate,
                                "to_gate": "G2",
                                "reason": f"KYC Express ({document_type.upper()}) enviado desde HSO Trading Desk",
                            }
                        ]
                    },
                )

        return {
            "odoo_synced": True,
            "partner_id": str(partner_id),
            "kyc_gate": final_gate,
            "attachment_ids": attachment_ids,
        }
    except Exception as exc:
        logger.warning("Sincronización KYC Express con Odoo omitida para %s: %s", user.email, exc)
        return {
            "odoo_synced": False,
            "partner_id": getattr(user, "odoo_partner_id", None),
            "kyc_gate": current_local_gate,
            "attachment_ids": [],
        }


def create_odoo_fueltrack_quote(
    *,
    user: Any,
    symbol: str,
    asset_name: str,
    market_mode: str,
    side: str,
    quantity: float,
    unit: str,
    incoterm: str | None,
    executed_unit_price: float,
    total_notional_usd: float,
    official_gov_benchmark: float = 0.0,
    fueltrack_dynamic_price: float = 0.0,
    bid_price: float = 0.0,
    ask_price: float = 0.0,
    source_timestamp: str = "",
    integrity_hash: str = "",
    origin_hub: str | None = None,
    destination: str | None = None,
    transport_mode: str | None = None,
    notes: str | None = None,
) -> dict[str, Any]:
    """Registra una cotización FuelTrack en Odoo 19 (crm.lead oportunidad + hso.fueltrack.quote si está instalado)."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        raise RuntimeError("Odoo quoting integration is disabled or not configured.")

    full_name = " ".join(p for p in [user.first_name, user.last_name] if p).strip() or user.email.split("@")[0]
    if user.odoo_partner_id and str(user.odoo_partner_id).isdigit():
        partner_id = int(user.odoo_partner_id)
    else:
        partner_id, _ = ensure_odoo_partner(
            email=user.email,
            full_name=full_name,
            company=user.company,
            phone=user.phone,
            website=user.website,
            is_company=(user.account_type == "business"),
        )

    meta = _get_odoo_routing_metadata()
    odoo_quote_id: int | None = None
    quote_ref = ""

    # 1. If native hso_fueltrack_quoting addon is installed in Odoo 19, create hso.fueltrack.quote
    if meta["has_fueltrack_quote_model"]:
        q_vals: dict[str, Any] = {
            "market_mode": "physical" if market_mode == "physical" else "digital",
            "symbol": symbol,
            "asset_name": asset_name,
            "side": "sell" if side == "sell" else "buy",
            "quantity": float(quantity),
            "unit": unit,
            "incoterm": incoterm or "FOB",
            "official_gov_benchmark": float(official_gov_benchmark or executed_unit_price),
            "fueltrack_dynamic_price": float(fueltrack_dynamic_price or executed_unit_price),
            "fueltrack_bid_price": float(bid_price or executed_unit_price),
            "fueltrack_ask_price": float(ask_price or executed_unit_price),
            "source_timestamp": source_timestamp,
            "source_url": "/api/quotes/submit",
            "sha256_integrity": integrity_hash,
            "state": "quoted",
        }
        created_q = odoo_json2_call("hso.fueltrack.quote", "create", {"vals_list": [q_vals]})
        odoo_quote_id = int(created_q[0] if isinstance(created_q, list) else created_q)
        q_rows = odoo_json2_call(
            "hso.fueltrack.quote",
            "search_read",
            {"domain": [["id", "=", odoo_quote_id]], "fields": ["id", "name"], "limit": 1},
        )
        quote_ref = str(q_rows[0].get("name") or f"FTQ-{odoo_quote_id:05d}") if q_rows else f"FTQ-{odoo_quote_id:05d}"

    # 2. Always register commercial Opportunity in Odoo CRM ('Trade Desk Form')
    lead_fields = meta["crm_lead_fields"]
    mode_label = "Físico Oil & Gas" if market_mode == "physical" else "Digital (Paper)"
    side_label = "Compra (Ask)" if side == "buy" else "Venta (Bid)"
    route_line = ""
    if origin_hub or destination:
        route_line = (
            f"<br/><strong>Ruta:</strong> {html.escape(origin_hub or 'Hub FuelTrack')} &rarr; "
            f"{html.escape(destination or 'Destino por confirmar')}"
            + (f" ({html.escape(transport_mode)})" if transport_mode else "")
        )
    notes_html = f"<hr/><p><strong>Notas del Trader:</strong><br/>{html.escape(notes.strip())}</p>" if notes and notes.strip() else ""
    ref_line = f"<br/><strong>Ref. Cotización Odoo:</strong> {html.escape(quote_ref)}" if quote_ref else ""

    desc_html = (
        f"<p><strong>Cotización Oficial FuelTrack · HSO Trading Desk</strong>{ref_line}</p>"
        f"<p><strong>Activo:</strong> {html.escape(symbol)} — {html.escape(asset_name)}<br/>"
        f"<strong>Modalidad:</strong> {mode_label} · {side_label}<br/>"
        f"<strong>Volumen:</strong> {quantity:,.4f} ({html.escape(unit)})<br/>"
        f"<strong>Incoterm:</strong> {html.escape(incoterm or 'N/A')}"
        f"{route_line}<br/>"
        f"<strong>Precio Unitario FuelTrack:</strong> ${executed_unit_price:,.4f} ({html.escape(unit)})<br/>"
        f"<strong>Nocional Total Estimado:</strong> ${total_notional_usd:,.2f} USD<br/>"
        f"<strong>Timestamp Fuente:</strong> {html.escape(source_timestamp)}<br/>"
        f"<strong>SHA-256 Integridad:</strong> <code>{html.escape(integrity_hash)}</code></p>"
        f"{notes_html}"
    )

    lead_vals: dict[str, Any] = {
        "name": f"Cotización FuelTrack · {symbol} ({quantity:,.0f} {unit.replace('USD/', '')})",
        "type": "opportunity",
        "partner_id": partner_id,
        "contact_name": full_name,
        "partner_name": user.company or False,
        "email_from": user.email,
        "phone": user.phone or False,
        "expected_revenue": round(float(total_notional_usd), 2),
        "description": desc_html,
    }
    if meta["crm_team_id"]:
        lead_vals["team_id"] = meta["crm_team_id"]
    tag_ids = [meta["crm_tags"][t] for t in ("trading desk",) if t in meta["crm_tags"]]
    if tag_ids and "tag_ids" in lead_fields:
        lead_vals["tag_ids"] = [[6, 0, tag_ids]]
    if "hso_consent_accepted" in lead_fields:
        lead_vals["hso_consent_accepted"] = True
    if "hso_consent_source" in lead_fields:
        lead_vals["hso_consent_source"] = "trading_desk_quote"
    if "hso_counterparty_role" in lead_fields:
        lead_vals["hso_counterparty_role"] = "buyer" if side == "buy" else "supplier"

    existing_quote_leads = odoo_json2_call(
        "crm.lead",
        "search_read",
        {
            "domain": [
                ["email_from", "=ilike", user.email],
                ["hso_consent_source", "=", "trading_desk_quote"],
            ],
            "fields": ["id", "expected_revenue"],
            "limit": 1,
            "order": "id desc",
        },
    )
    if existing_quote_leads:
        lead_id = int(existing_quote_leads[0]["id"])
        prev_rev = float(existing_quote_leads[0].get("expected_revenue") or 0.0)
        odoo_json2_call(
            "crm.lead",
            "write",
            {
                "ids": [lead_id],
                "vals": {
                    "expected_revenue": round(prev_rev + float(total_notional_usd), 2),
                },
            },
        )
        odoo_json2_call(
            "mail.message",
            "create",
            {
                "vals_list": [
                    {
                        "model": "crm.lead",
                        "res_id": lead_id,
                        "message_type": "comment",
                        "body": desc_html,
                    }
                ]
            },
        )
    else:
        created_lead = odoo_json2_call("crm.lead", "create", {"vals_list": [lead_vals]})
        lead_id = int(created_lead[0] if isinstance(created_lead, list) else created_lead)

    if not quote_ref:
        quote_ref = f"CRM-Q-{lead_id:05d}"

    return {
        "ok": True,
        "quote_ref": quote_ref,
        "odoo_lead_id": lead_id,
        "odoo_quote_id": odoo_quote_id,
        "partner_id": partner_id,
        "synced_to_quote_model": bool(odoo_quote_id),
    }


def list_odoo_user_quotes(*, email: str, partner_id: str | int | None = None, limit: int = 20) -> list[dict[str, Any]]:
    """Lista las cotizaciones FuelTrack registradas en Odoo CRM por el trader autenticado."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        return []

    clean_email = email.strip().lower()
    owner_cond: list[Any] = (
        ["|", ["partner_id", "=", int(partner_id)], ["email_from", "=ilike", clean_email]]
        if (partner_id and str(partner_id).isdigit())
        else [["email_from", "=ilike", clean_email]]
    )
    domain: list[Any] = ["&", ["name", "ilike", "Cotización FuelTrack"]] + owner_cond
    rows = odoo_json2_call(
        "crm.lead",
        "search_read",
        {
            "domain": domain,
            "fields": ["id", "name", "expected_revenue", "stage_id", "team_id", "create_date"],
            "limit": max(1, min(limit, 50)),
            "order": "id desc",
        },
    )
    out: list[dict[str, Any]] = []
    for r in rows:
        stage = r["stage_id"][1] if isinstance(r.get("stage_id"), list) and len(r["stage_id"]) > 1 else "New"
        team = r["team_id"][1] if isinstance(r.get("team_id"), list) and len(r["team_id"]) > 1 else "Trade Desk Form"
        out.append(
            {
                "lead_id": int(r["id"]),
                "quote_ref": f"CRM-Q-{int(r['id']):05d}",
                "name": str(r.get("name") or ""),
                "expected_revenue": float(r.get("expected_revenue") or 0.0),
                "stage": stage,
                "team": team,
                "created_at": str(r.get("create_date") or ""),
            }
        )
    return out


def _resolve_odoo_partner_ids(*, email: str, partner_id: str | int | None = None) -> list[int]:
    """Resolve authenticated partner IDs in Odoo 19 scoped strictly to user partner_id or email."""
    ids: list[int] = []
    if partner_id and str(partner_id).isdigit():
        ids.append(int(partner_id))
        return ids
    clean_email = email.strip().lower()
    if not clean_email:
        return ids
    rows = odoo_json2_call(
        "res.partner",
        "search_read",
        {"domain": [["email", "=ilike", clean_email]], "fields": ["id"], "limit": 5},
    )
    for row in rows:
        if isinstance(row, dict) and str(row.get("id", "")).isdigit():
            ids.append(int(row["id"]))
    return ids


def _build_odoo_invoice_portal_url(invoice_id: int, access_token: str | None) -> str | None:
    base = (settings.ODOO_URL or "").strip().rstrip("/")
    if not base:
        return None
    if access_token:
        return f"{base}/my/invoices/{int(invoice_id)}?access_token={access_token}"
    return f"{base}/my/invoices/{int(invoice_id)}"


def list_customer_invoices_odoo(
    *,
    email: str,
    partner_id: str | int | None = None,
    limit: int = 100,
    offset: int = 0,
    include_paid: bool = True,
) -> list[dict[str, Any]]:
    """Query Odoo 19 account.move invoices strictly owned by the authenticated user."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        return []

    partner_ids = _resolve_odoo_partner_ids(email=email, partner_id=partner_id)
    if not partner_ids:
        return []

    domain: list[Any] = [
        ["partner_id", "in", partner_ids],
        ["move_type", "in", ["out_invoice", "out_refund"]],
        ["state", "!=", "cancel"],
    ]
    if not include_paid:
        domain.append(["payment_state", "!=", "paid"])

    rows = odoo_json2_call(
        "account.move",
        "search_read",
        {
            "domain": domain,
            "fields": [
                "id",
                "name",
                "partner_id",
                "invoice_date",
                "invoice_date_due",
                "amount_total",
                "amount_residual",
                "amount_untaxed",
                "amount_tax",
                "currency_id",
                "state",
                "payment_state",
                "move_type",
                "access_token",
            ],
            "limit": max(1, min(limit, 500)),
            "offset": max(0, offset),
            "order": "invoice_date desc, id desc",
        },
    )
    invoices: list[dict[str, Any]] = []
    for inv in rows:
        inv_id = int(inv["id"])
        p_raw = inv.get("partner_id")
        p_name = p_raw[1] if isinstance(p_raw, list) and len(p_raw) > 1 else None
        c_raw = inv.get("currency_id")
        currency_sym = c_raw[1] if isinstance(c_raw, list) and len(c_raw) > 1 else "USD"
        token = str(inv.get("access_token") or "") or None
        invoices.append(
            {
                "id": inv_id,
                "name": str(inv.get("name") or f"INV-{inv_id}"),
                "partner_name": p_name,
                "invoice_date": inv.get("invoice_date") or None,
                "invoice_date_due": inv.get("invoice_date_due") or None,
                "amount_total": round(float(inv.get("amount_total") or 0.0), 2),
                "amount_residual": round(float(inv.get("amount_residual") or 0.0), 2),
                "amount_untaxed": round(float(inv.get("amount_untaxed") or 0.0), 2)
                if inv.get("amount_untaxed") is not None
                else None,
                "amount_tax": round(float(inv.get("amount_tax") or 0.0), 2)
                if inv.get("amount_tax") is not None
                else None,
                "currency_symbol": currency_sym,
                "state": str(inv.get("state") or "draft"),
                "payment_state": str(inv.get("payment_state") or "not_paid"),
                "move_type": str(inv.get("move_type") or "out_invoice"),
                "invoice_portal_url": _build_odoo_invoice_portal_url(inv_id, token),
            }
        )
    return invoices


def get_customer_invoice_portal_url_odoo(
    *,
    invoice_id: int,
    email: str,
    partner_id: str | int | None = None,
) -> str | None:
    """Validate ownership of a single Odoo 19 invoice and return its portal URL."""
    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        return None
    partner_ids = _resolve_odoo_partner_ids(email=email, partner_id=partner_id)
    if not partner_ids:
        return None
    rows = odoo_json2_call(
        "account.move",
        "search_read",
        {
            "domain": [
                ["id", "=", int(invoice_id)],
                ["partner_id", "in", partner_ids],
                ["move_type", "in", ["out_invoice", "out_refund"]],
            ],
            "fields": ["id", "access_token"],
            "limit": 1,
        },
    )
    if not rows:
        return None
    token = str(rows[0].get("access_token") or "") or None
    return _build_odoo_invoice_portal_url(int(rows[0]["id"]), token)

