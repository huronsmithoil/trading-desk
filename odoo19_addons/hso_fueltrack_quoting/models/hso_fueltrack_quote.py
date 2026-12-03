# -*- coding: utf-8 -*-
"""Odoo 19 FuelTrack Quoting Engine model supporting Physical Oil & Gas and Digital Papers."""
import hashlib
import json
import logging
import re
from urllib.parse import urlparse

import requests
from odoo import _, api, fields, models
from odoo.exceptions import UserError, ValidationError

_logger = logging.getLogger(__name__)
_SAFE_SYMBOL_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


class HsoFueltrackQuote(models.Model):
    """Institutional quote anchored to live FuelTrack Pro SOX 404 Bid/Ask pricing."""

    _name = "hso.fueltrack.quote"
    _description = "HSO FuelTrack Commodity Quote"
    _inherit = ["mail.thread", "mail.activity.mixin"]
    _order = "create_date desc, id desc"

    name = fields.Char(
        string="Referencia",
        required=True,
        copy=False,
        readonly=True,
        default=lambda self: _("Nuevo"),
        tracking=True,
    )
    user_id = fields.Many2one(
        "res.users",
        string="Trader / Usuario",
        required=True,
        default=lambda self: self.env.user,
        tracking=True,
        index=True,
    )
    company_id = fields.Many2one(
        "res.company",
        string="Compañía",
        required=True,
        default=lambda self: self.env.company,
        index=True,
    )
    market_mode = fields.Selection(
        [
            ("physical", "Mercado Físico (Oil & Gas)"),
            ("digital", "Mercado Digital (Papers)"),
        ],
        string="Modalidad de Mercado",
        required=True,
        default="physical",
        tracking=True,
    )
    symbol = fields.Char(
        string="Código FuelTrack (FT-*)",
        required=True,
        default="FT-CRU-WTI-CUSH",
        tracking=True,
        index=True,
    )
    asset_name = fields.Char(string="Activo / Commodity", readonly=True)
    side = fields.Selection(
        [
            ("buy", "Compra / Long (Ask)"),
            ("sell", "Venta / Short (Bid)"),
        ],
        string="Operación",
        required=True,
        default="buy",
        tracking=True,
    )
    quantity = fields.Float(
        string="Volumen / Cantidad",
        required=True,
        default=100.0,
        digits=(16, 4),
        tracking=True,
    )
    unit = fields.Char(
        string="Unidad",
        default="USD/bbl",
        readonly=True,
    )
    incoterm = fields.Selection(
        [
            ("EXW", "EXW — Ex Works"),
            ("FCA", "FCA — Free Carrier"),
            ("FOB", "FOB — Free On Board"),
            ("CFR", "CFR — Cost and Freight"),
            ("CIF", "CIF — Cost, Insurance & Freight"),
            ("DAP", "DAP — Delivered at Place"),
            ("DDP", "DDP — Delivered Duty Paid"),
        ],
        string="Incoterm 2020",
        default="FOB",
        tracking=True,
    )
    official_gov_benchmark = fields.Float(
        string="Benchmark Base (SOX 404)",
        digits=(16, 4),
        readonly=True,
    )
    fueltrack_dynamic_price = fields.Float(
        string="Precio FuelTrack Dinámico",
        digits=(16, 4),
        readonly=True,
        tracking=True,
    )
    fueltrack_bid_price = fields.Float(
        string="FuelTrack Bid",
        digits=(16, 4),
        readonly=True,
    )
    fueltrack_ask_price = fields.Float(
        string="FuelTrack Ask",
        digits=(16, 4),
        readonly=True,
    )
    executed_unit_price = fields.Float(
        string="Precio Unitario Cotizado",
        digits=(16, 4),
        compute="_compute_quote_totals",
        store=True,
    )
    total_notional_usd = fields.Float(
        string="Nocional Total (USD)",
        digits=(16, 2),
        compute="_compute_quote_totals",
        store=True,
        tracking=True,
    )
    source_timestamp = fields.Char(string="Timestamp Fuente (UTC)", readonly=True)
    source_url = fields.Char(string="Origen Auditado", readonly=True)
    sha256_integrity = fields.Char(
        string="Hash SHA-256",
        readonly=True,
        index=True,
    )
    state = fields.Selection(
        [
            ("draft", "Borrador"),
            ("quoted", "Cotizado (FuelTrack)"),
            ("locked", "Confirmado"),
            ("cancelled", "Cancelado"),
        ],
        string="Estado",
        required=True,
        default="draft",
        tracking=True,
    )

    _name_unique = models.Constraint(
        "UNIQUE(name)",
        "La referencia de la cotización debe ser única.",
    )
    _positive_quantity = models.Constraint(
        "CHECK(quantity > 0)",
        "La cantidad debe ser estrictamente positiva.",
    )

    @api.depends("side", "quantity", "fueltrack_bid_price", "fueltrack_ask_price", "fueltrack_dynamic_price")
    def _compute_quote_totals(self):
        for rec in self:
            if rec.side == "sell":
                unit_px = rec.fueltrack_bid_price or rec.fueltrack_dynamic_price or 0.0
            else:
                unit_px = rec.fueltrack_ask_price or rec.fueltrack_dynamic_price or 0.0
            rec.executed_unit_price = round(unit_px, 4)
            rec.total_notional_usd = round((rec.quantity or 0.0) * unit_px, 2)

    @api.constrains("symbol")
    def _check_symbol_format(self):
        for rec in self:
            sym = (rec.symbol or "").strip()
            if not _SAFE_SYMBOL_RE.match(sym):
                raise ValidationError(_("Formato inválido de símbolo FuelTrack."))

    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            if vals.get("name", _("Nuevo")) == _("Nuevo"):
                vals["name"] = (
                    self.env["ir.sequence"].next_by_code("hso.fueltrack.quote") or _("FTQ-DRAFT")
                )
        return super().create(vals_list)

    def action_fetch_live_quote(self):
        """Fetch live 15m SOX 404 Bid/Ask pricing from FuelTrack Pro server-side."""
        params = self.env["ir.config_parameter"].sudo()
        base_url = (params.get_param("fueltrack.base_url") or "").strip().rstrip("/")
        api_key = (params.get_param("fueltrack.api_key") or "").strip()

        if not base_url or not api_key:
            raise UserError(
                _("Configura fueltrack.base_url y fueltrack.api_key en Parámetros del Sistema antes de cotizar.")
            )

        parsed = urlparse(base_url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise UserError(_("URL de FuelTrack inválida en Parámetros del Sistema."))

        headers = {
            "x-api-key": api_key,
            "X-FuelTrack-Api-Key": api_key,
            "Accept": "application/json",
        }

        for rec in self:
            clean_sym = (rec.symbol or "").strip()
            if not _SAFE_SYMBOL_RE.match(clean_sym):
                raise UserError(_("Símbolo FuelTrack inválido: %s") % clean_sym)

            endpoint_path = f"/public/ohlcv/{clean_sym}"
            url = f"{base_url}{endpoint_path}"
            try:
                resp = requests.get(
                    url,
                    params={"timeframe": "15m"},
                    headers=headers,
                    timeout=(5, 15),
                    verify=True,
                )
                resp.raise_for_status()
                payload = resp.json()
            except requests.RequestException as exc:
                _logger.warning("FuelTrack quote fetch error for %s: %s", clean_sym, exc)
                raise UserError(_("Error conectando con FuelTrack: %s") % exc)

            sox = payload.get("sox404_dual_reference") or {}
            candles = payload.get("data") or []
            last_close = float(candles[-1].get("close") or 0.0) if candles else 0.0
            dyn_price = float(sox.get("fueltrack_dynamic_price") or sox.get("FuelTrack_Price") or last_close)
            if dyn_price <= 0:
                raise UserError(_("FuelTrack no devolvió precio vivo para %s.") % clean_sym)

            gov_bench = float(sox.get("official_gov_benchmark") or dyn_price)
            bid_px = float(sox.get("fueltrack_bid_price") or round(dyn_price * 0.9988, 4))
            ask_px = float(sox.get("fueltrack_ask_price") or round(dyn_price * 1.0012, 4))
            if "gal" in (rec.unit or "").lower() and dyn_price > 15.0:
                gal_factor = 1.0 / 42.0
                gov_bench = round(gov_bench * gal_factor, 4)
                dyn_price = round(dyn_price * gal_factor, 4)
                bid_px = round(bid_px * gal_factor, 4)
                ask_px = round(ask_px * gal_factor, 4)
            src_ts = str(payload.get("source_timestamp") or fields.Datetime.now())
            audit_sha = str(payload.get("audit_sha256") or "").strip()
            if not audit_sha:
                digest_src = json.dumps(
                    {
                        "symbol": clean_sym,
                        "market_mode": rec.market_mode,
                        "bid": bid_px,
                        "ask": ask_px,
                        "source_timestamp": src_ts,
                        "source_url": endpoint_path,
                    },
                    sort_keys=True,
                )
                audit_sha = hashlib.sha256(digest_src.encode("utf-8")).hexdigest()

            rec.write(
                {
                    "asset_name": payload.get("name") or clean_sym,
                    "official_gov_benchmark": gov_bench,
                    "fueltrack_dynamic_price": dyn_price,
                    "fueltrack_bid_price": bid_px,
                    "fueltrack_ask_price": ask_px,
                    "source_timestamp": src_ts,
                    "source_url": endpoint_path,
                    "sha256_integrity": audit_sha,
                    "state": "quoted",
                }
            )
        return True

    def action_lock_quote(self):
        for rec in self:
            if rec.state != "quoted":
                raise UserError(_("Solo puedes confirmar registros ya cotizados con FuelTrack."))
            rec.state = "locked"
        return True

    def action_cancel_quote(self):
        self.write({"state": "cancelled"})
        return True
