"""FuelTrack Quoting Engine router supporting Physical Oil & Gas and Digital Papers."""
from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.auth_router import _get_current_user
from app.auth.rate_limit import check_rate_limit
from app.config import settings
from app.db.database import get_db
from app.db.models import User
from app.integrations.fueltrack.client import get_fueltrack_client
from app.integrations.fueltrack.origin_normalizer import (
    MASTER_WELLS_PORTS_REFINERIES,
    resolve_normalized_origins,
)
from app.integrations.fueltrack.report_builder import (
    build_referential_report,
    render_referential_pdf,
)
from app.integrations.odoo_bridge import (
    create_odoo_fueltrack_quote,
    is_observer_gate,
    is_odoo_configured,
    list_odoo_user_quotes,
)

router = APIRouter(prefix="/quotes", tags=["FuelTrack Quoting Engine"])

_SAFE_SYMBOL_RE = re.compile(r"^[A-Za-z0-9 .,_=/()&+:^-]{1,80}$")

SHIPPING_DESTINATIONS: dict[str, dict[str, Any]] = {
    "HOUSTON_TX": {
        "key": "HOUSTON_TX",
        "name": "Houston Ship Channel, Texas, US",
        "country": "United States",
        "region": "US Gulf Coast (PADD 3)",
        "lat": 29.7604,
        "lon": -95.3698,
    },
    "NEW_ORLEANS_LA": {
        "key": "NEW_ORLEANS_LA",
        "name": "Port of South Louisiana / New Orleans, US",
        "country": "United States",
        "region": "US Gulf Coast (LOOP)",
        "lat": 29.9511,
        "lon": -90.0715,
    },
    "NEW_YORK_NY": {
        "key": "NEW_YORK_NY",
        "name": "New York Harbor, NY/NJ, US",
        "country": "United States",
        "region": "US Atlantic Coast (PADD 1)",
        "lat": 40.6681,
        "lon": -74.0451,
    },
    "MIAMI_FL": {
        "key": "MIAMI_FL",
        "name": "PortMiami / South Florida Terminal, US",
        "country": "United States",
        "region": "US Southeast",
        "lat": 25.7617,
        "lon": -80.1918,
    },
    "LOS_ANGELES_CA": {
        "key": "LOS_ANGELES_CA",
        "name": "Port of Los Angeles / Long Beach, US",
        "country": "United States",
        "region": "US West Coast (PADD 5)",
        "lat": 33.7405,
        "lon": -118.2720,
    },
    "ROTTERDAM_NL": {
        "key": "ROTTERDAM_NL",
        "name": "Port of Rotterdam (ARA Hub), Netherlands",
        "country": "Netherlands",
        "region": "Northwest Europe",
        "lat": 51.9244,
        "lon": 4.4777,
    },
    "SINGAPORE_SG": {
        "key": "SINGAPORE_SG",
        "name": "Port of Singapore (Jurong Hub), Singapore",
        "country": "Singapore",
        "region": "Asia-Pacific",
        "lat": 1.2644,
        "lon": 103.8220,
    },
    "FUJAIRAH_AE": {
        "key": "FUJAIRAH_AE",
        "name": "Port of Fujairah, UAE",
        "country": "United Arab Emirates",
        "region": "Middle East Gulf",
        "lat": 25.1288,
        "lon": 56.3265,
    },
    "CARTAGENA_CO": {
        "key": "CARTAGENA_CO",
        "name": "Puerto de Cartagena / Mamonal, Colombia",
        "country": "Colombia",
        "region": "Caribbean / Andean",
        "lat": 10.3910,
        "lon": -75.4794,
    },
    "VERACRUZ_MX": {
        "key": "VERACRUZ_MX",
        "name": "Puerto de Veracruz, México",
        "country": "Mexico",
        "region": "Gulf of Mexico",
        "lat": 19.1738,
        "lon": -96.1342,
    },
}

_LEGACY_PROVIDER_RE = re.compile(r"\b(?:EIA|DTN|FRED|Argus|Platts|Bloomberg|S&P\s*Global|HSO\s*Trade)\b", re.IGNORECASE)


def _sanitize_logistics_text(text: str) -> str:
    cleaned = _LEGACY_PROVIDER_RE.sub("FuelTrack", str(text or "")).strip()
    return re.sub(r"\s{2,}", " ", cleaned)


def _bbl_to_unit_factor(unit: str) -> float:
    u = (unit or "USD/bbl").strip().lower()
    if "/gal" in u:
        return 1.0 / 42.0
    if "/mmbtu" in u:
        return 1.0 / 5.8
    return 1.0


class QuotePreviewRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=80)
    market_mode: Literal["physical", "digital"] = "physical"
    side: Literal["buy", "sell"] = "buy"
    quantity: float = Field(gt=0, le=10_000_000)
    incoterm: Optional[Literal["EXW", "FCA", "FOB", "CFR", "CIF", "DAP", "DDP"]] = "FOB"


class QuotePreviewResponse(BaseModel):
    symbol: str
    asset_name: str
    category: str
    market_mode: Literal["physical", "digital"]
    side: Literal["buy", "sell"]
    quantity: float
    unit: str
    incoterm: Optional[str] = None
    is_physical_eligible: bool
    api_gravity: Optional[float] = None
    sulfur_pct: Optional[float] = None
    basin_hub: Optional[str] = None
    official_gov_benchmark: float
    fueltrack_dynamic_price: float
    bid_price: float
    ask_price: float
    executed_unit_price: float
    spread_bps: float
    total_notional_usd: float
    source: str
    source_status: str
    source_timestamp: str
    valid_until_utc: str
    integrity_hash: str


class ShippingDestinationItem(BaseModel):
    key: str
    name: str
    country: str
    region: str


class ShippingEstimateRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=80)
    quantity: float = Field(gt=0, le=10_000_000)
    incoterm: Literal["EXW", "FCA", "FOB", "CFR", "CIF", "DAP", "DDP"] = "CIF"
    transport_mode: Literal["AUTO", "PIPELINE", "MARITIME", "BARGE", "RAIL", "TRUCK"] = "AUTO"
    destination_key: str = Field(default="HOUSTON_TX", min_length=2, max_length=40)


class ShippingEstimateResponse(BaseModel):
    symbol: str
    asset_name: str
    category: str
    quantity: float
    unit: str
    incoterm: str
    transport_mode: str
    origin_hub: str
    destination_key: str
    destination_name: str
    route_distance_miles: Optional[float] = None
    transit_time_estimated: str
    api_gravity: Optional[float] = None
    sulfur_pct: Optional[float] = None
    base_commodity_unit_price: float
    freight_unit_cost: float
    fuel_surcharge_unit_cost: float
    terminal_handling_unit_cost: float
    insurance_and_shrinkage_unit_cost: float
    regional_tax_unit_cost: float
    average_estimated_unit_price: float
    average_estimated_total_usd: float
    is_average_estimate: bool
    disclaimer: str
    regulatory_basis: str
    source: str
    source_status: str
    source_timestamp: str
    upstream_quote_hash: Optional[str] = None
    integrity_hash: str


_SHIPPING_DISCLAIMER = (
    "Cálculo de Precio Promedio Estimado de Envío basado en tarifas logísticas FuelTrack. "
    "Valor promedio referencial sujeto a confirmación contractual, nominación de terminal y condiciones vigentes de flete."
)


@router.post("/preview", response_model=QuotePreviewResponse)
def preview_quote(body: QuotePreviewRequest, request: Request) -> QuotePreviewResponse:
    """Calculate a real-time SOX 404 Bid/Ask quote from cached FuelTrack pricing."""
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(f"quote:{client_ip}", max_attempts=max(30, settings.MARKET_RATE_LIMIT_PER_MIN), window_seconds=60):
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded for quoting endpoint.",
            headers={"Retry-After": "60"},
        )

    clean_sym = body.symbol.strip()
    if not _SAFE_SYMBOL_RE.match(clean_sym):
        raise HTTPException(status_code=400, detail="Invalid symbol format.")

    ft = get_fueltrack_client()
    snapshot = ft.get_markets_snapshot()
    items = snapshot.get("items") or []
    asset = next((x for x in items if x["symbol"].upper() == clean_sym.upper()), None)
    if asset is None:
        raise HTTPException(status_code=404, detail=f"Asset '{clean_sym}' not found in live FuelTrack catalog.")

    if body.market_mode == "physical" and not asset.get("is_physical_eligible"):
        raise HTTPException(
            status_code=400,
            detail="Este activo no es elegible para envío físico Oil & Gas. Cambia a Mercado Digital (Papers) para cotizarlo.",
        )

    ohlcv = ft.get_ohlcv(clean_sym, timeframe="1M")
    sox = ohlcv.get("sox404") if isinstance(ohlcv.get("sox404"), dict) else {}

    spot = float(asset["price"])
    dyn_price = float(sox.get("fueltrack_dynamic_price") or sox.get("FuelTrack_Price") or ohlcv.get("latest_price") or spot)
    gov_bench = float(sox.get("official_gov_benchmark") or spot)
    bid = float(sox.get("fueltrack_bid_price") or round(dyn_price * 0.9988, 4))
    ask = float(sox.get("fueltrack_ask_price") or round(dyn_price * 1.0012, 4))

    if bid > ask:
        bid, ask = ask, bid

    unit_px = bid if body.side == "sell" else ask
    spread_bps = round(((ask - bid) / dyn_price) * 10_000.0, 2) if dyn_price > 0 else 24.0
    total_usd = round(float(body.quantity) * unit_px, 2)

    now = datetime.now(timezone.utc)
    valid_until = (now + timedelta(seconds=60)).isoformat()
    src_ts = str(ohlcv.get("as_of_utc") or asset.get("source_timestamp") or now.isoformat())

    digest_payload = {
        "symbol": asset["symbol"],
        "market_mode": body.market_mode,
        "side": body.side,
        "quantity": body.quantity,
        "executed_unit_price": round(unit_px, 4),
        "total_notional_usd": total_usd,
        "source_timestamp": src_ts,
    }
    integrity_hash = hashlib.sha256(
        json.dumps(digest_payload, sort_keys=True).encode("utf-8")
    ).hexdigest()

    return QuotePreviewResponse(
        symbol=asset["symbol"],
        asset_name=asset["name"],
        category=asset["category"],
        market_mode=body.market_mode,
        side=body.side,
        quantity=round(float(body.quantity), 4),
        unit=asset["unit"],
        incoterm=(body.incoterm or "FOB") if body.market_mode == "physical" else None,
        is_physical_eligible=bool(asset.get("is_physical_eligible")),
        api_gravity=asset.get("api_gravity"),
        sulfur_pct=asset.get("sulfur_pct"),
        basin_hub=asset.get("basin_hub"),
        official_gov_benchmark=round(gov_bench, 4),
        fueltrack_dynamic_price=round(dyn_price, 4),
        bid_price=round(bid, 4),
        ask_price=round(ask, 4),
        executed_unit_price=round(unit_px, 4),
        spread_bps=spread_bps,
        total_notional_usd=total_usd,
        source=asset.get("source", "FuelTrack Price"),
        source_status=str(ohlcv.get("source_status") or snapshot.get("source_status") or "LIVE"),
        source_timestamp=src_ts,
        valid_until_utc=valid_until,
        integrity_hash=integrity_hash,
    )


@router.get("/shipping-destinations", response_model=list[ShippingDestinationItem])
def list_shipping_destinations() -> list[ShippingDestinationItem]:
    """Return curated maritime/pipeline destination hubs for Oil & Gas shipping average estimates."""
    return [
        ShippingDestinationItem(
            key=v["key"],
            name=v["name"],
            country=v["country"],
            region=v["region"],
        )
        for v in SHIPPING_DESTINATIONS.values()
    ]


@router.post("/shipping-estimate", response_model=ShippingEstimateResponse)
def estimate_physical_shipping(body: ShippingEstimateRequest, request: Request) -> ShippingEstimateResponse:
    """Calculate a FuelTrack Average Referential Shipping Price Estimate for physical Oil & Gas streams."""
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(
        f"quote_ship:{client_ip}",
        max_attempts=max(30, settings.MARKET_RATE_LIMIT_PER_MIN),
        window_seconds=60,
    ):
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded for shipping estimate endpoint.",
            headers={"Retry-After": "60"},
        )

    clean_sym = body.symbol.strip()
    if not _SAFE_SYMBOL_RE.match(clean_sym):
        raise HTTPException(status_code=400, detail="Invalid symbol format.")

    dest_key = body.destination_key.strip().upper()
    dest = SHIPPING_DESTINATIONS.get(dest_key)
    if dest is None:
        raise HTTPException(status_code=400, detail=f"Unsupported destination_key '{dest_key}'.")

    ft = get_fueltrack_client()
    snapshot = ft.get_markets_snapshot()
    items = snapshot.get("items") or []
    asset = next((x for x in items if x["symbol"].upper() == clean_sym.upper()), None)
    if asset is None:
        raise HTTPException(status_code=404, detail=f"Asset '{clean_sym}' not found in live FuelTrack catalog.")

    if not asset.get("is_physical_eligible"):
        raise HTTPException(
            status_code=400,
            detail="La cotización por envío físico aplica exclusivamente a corrientes Oil & Gas elegibles. Utiliza Cotización por Papers para este activo.",
        )

    unit = str(asset.get("unit") or "USD/bbl")
    unit_scale = _bbl_to_unit_factor(unit)
    base_unit_px = round(float(asset["price"]), 4)
    origin_hub = str(asset.get("basin_hub") or asset.get("country") or "Primary Origin Terminal")

    raw_quote = ft.get_logistics_shipping_quote(
        product_id=asset["symbol"],
        dest_lat=float(dest["lat"]),
        dest_lon=float(dest["lon"]),
        dest_name=str(dest["name"]),
        transport_mode=body.transport_mode,
    )

    if isinstance(raw_quote, dict) and isinstance(raw_quote.get("cost_breakdown_per_barrel"), dict):
        cb = raw_quote["cost_breakdown_per_barrel"]
        logistics = raw_quote.get("logistics") if isinstance(raw_quote.get("logistics"), dict) else {}
        origin_ref = raw_quote.get("origin_refinery") if isinstance(raw_quote.get("origin_refinery"), dict) else {}

        freight_bbl = float(cb.get("freight_tariff") or 0.0)
        surcharge_bbl = float(cb.get("eia_fuel_surcharge") or 0.0)
        terminal_bbl = float(cb.get("terminal_handling_fee") or 0.0)
        shrinkage_bbl = float(cb.get("transit_shrinkage_loss") or 0.0)
        tax_bbl = float(cb.get("total_regional_taxes_bbl") or 0.0)

        raw_freight = freight_bbl * unit_scale
        raw_surcharge = surcharge_bbl * unit_scale
        raw_terminal = terminal_bbl * unit_scale
        # Average marine/cargo insurance reserve (~0.18% on CIF/DAP) + transit shrinkage
        raw_insurance = (shrinkage_bbl * unit_scale) + (base_unit_px * 0.0018)
        raw_tax = tax_bbl * unit_scale

        route_miles = (
            round(float(logistics["route_distance_miles"]), 2)
            if logistics.get("route_distance_miles") is not None
            else None
        )
        transit_est = str(logistics.get("transit_time_estimated") or "Referencial FuelTrack")
        regulatory = _sanitize_logistics_text(
            str(logistics.get("regulatory_basis") or "Estándar logístico y tarifa FSC FuelTrack")
        )
        origin_name = str(origin_ref.get("name") or origin_hub)
        if "Primary Origin Hub:" in origin_name:
            origin_name = origin_name.replace("Primary Origin Hub:", "").strip()
        upstream_hash = raw_quote.get("quote_hash_sha256")
        source_status = str(snapshot.get("source_status") or "LIVE")
    else:
        # Transparent deterministic Incoterm benchmark schedule when upstream /logistics/quote is offline
        raw_freight = (4.20 if body.transport_mode in ("PIPELINE", "AUTO") else 6.85) * unit_scale
        raw_surcharge = 0.25 * unit_scale
        raw_terminal = 0.28 * unit_scale
        raw_insurance = (0.12 * unit_scale) + (base_unit_px * 0.0018)
        raw_tax = 0.35 * unit_scale
        route_miles = None
        transit_est = "Tránsito promedio sujeto a nominación logística"
        regulatory = "Cálculo promedio referencial bajo estándar FuelTrack Logistics"
        origin_name = origin_hub
        upstream_hash = None
        source_status = "STALE"

    # Apply Incoterm 2020 cost inclusion deterministically
    incoterm = body.incoterm.upper()
    if incoterm == "EXW":
        terminal_cost = 0.0
        freight_cost = 0.0
        surcharge_cost = 0.0
        insurance_cost = 0.0
        tax_cost = 0.0
    elif incoterm in ("FCA", "FOB"):
        terminal_cost = raw_terminal
        freight_cost = 0.0
        surcharge_cost = 0.0
        insurance_cost = 0.0
        tax_cost = 0.0
    elif incoterm == "CFR":
        terminal_cost = raw_terminal
        freight_cost = raw_freight
        surcharge_cost = raw_surcharge
        insurance_cost = 0.0
        tax_cost = 0.0
    elif incoterm in ("CIF", "DAP"):
        terminal_cost = raw_terminal
        freight_cost = raw_freight
        surcharge_cost = raw_surcharge
        insurance_cost = raw_insurance
        tax_cost = 0.0
    else:  # DDP
        terminal_cost = raw_terminal
        freight_cost = raw_freight
        surcharge_cost = raw_surcharge
        insurance_cost = raw_insurance
        tax_cost = raw_tax

    avg_unit = round(
        base_unit_px + terminal_cost + freight_cost + surcharge_cost + insurance_cost + tax_cost,
        4,
    )
    avg_total = round(float(body.quantity) * avg_unit, 2)
    now_iso = datetime.now(timezone.utc).isoformat()
    src_ts = str(asset.get("source_timestamp") or now_iso)

    digest_payload = {
        "symbol": asset["symbol"],
        "quantity": round(float(body.quantity), 4),
        "incoterm": incoterm,
        "transport_mode": body.transport_mode,
        "destination_key": dest_key,
        "average_estimated_unit_price": avg_unit,
        "average_estimated_total_usd": avg_total,
        "source_timestamp": src_ts,
    }
    integrity_hash = hashlib.sha256(
        json.dumps(digest_payload, sort_keys=True).encode("utf-8")
    ).hexdigest()

    return ShippingEstimateResponse(
        symbol=asset["symbol"],
        asset_name=asset["name"],
        category=asset["category"],
        quantity=round(float(body.quantity), 4),
        unit=unit,
        incoterm=incoterm,
        transport_mode=body.transport_mode,
        origin_hub=_sanitize_logistics_text(origin_name),
        destination_key=dest_key,
        destination_name=str(dest["name"]),
        route_distance_miles=route_miles,
        transit_time_estimated=_sanitize_logistics_text(transit_est),
        api_gravity=asset.get("api_gravity"),
        sulfur_pct=asset.get("sulfur_pct"),
        base_commodity_unit_price=base_unit_px,
        freight_unit_cost=round(freight_cost, 4),
        fuel_surcharge_unit_cost=round(surcharge_cost, 4),
        terminal_handling_unit_cost=round(terminal_cost, 4),
        insurance_and_shrinkage_unit_cost=round(insurance_cost, 4),
        regional_tax_unit_cost=round(tax_cost, 4),
        average_estimated_unit_price=avg_unit,
        average_estimated_total_usd=avg_total,
        is_average_estimate=True,
        disclaimer=_SHIPPING_DISCLAIMER,
        regulatory_basis=regulatory,
        source="FuelTrack Logistics & Price Engine",
        source_status=source_status,
        source_timestamp=src_ts,
        upstream_quote_hash=str(upstream_hash) if upstream_hash else None,
        integrity_hash=integrity_hash,
    )


def _scrub_upstream_obj(obj: Any) -> Any:
    """Recursively remove legacy provider keys/labels from FuelTrack payloads."""
    if isinstance(obj, dict):
        cleaned: dict[str, Any] = {}
        for k, v in obj.items():
            kl = str(k).lower()
            if "platts" in kl:
                continue
            if kl == "eia_fuel_surcharge":
                cleaned["fuel_surcharge"] = _scrub_upstream_obj(v)
                continue
            if kl.startswith("eia_"):
                continue
            cleaned[k] = _scrub_upstream_obj(v)
        return cleaned
    if isinstance(obj, list):
        return [_scrub_upstream_obj(x) for x in obj]
    if isinstance(obj, str):
        return _sanitize_logistics_text(obj)
    return obj


class IncotermFullQuoteRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=80)
    zone_id: Optional[str] = Field(default=None, max_length=80)
    destination: str = Field(default="Houston, Texas", max_length=160)
    dest_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    dest_lon: Optional[float] = Field(default=None, ge=-180, le=180)
    incoterm: Literal["FOB", "FAS", "CFR", "CIF", "EXW", "FCA", "RACK", "CPT", "CIP", "DAP", "DDP"] = "FOB"
    transport_mode: Literal["auto", "truck", "pipeline", "marine_barge", "ocean_tanker"] = "auto"
    lot_tier: Literal[
        "truck_tanker",
        "jobber_fleet",
        "pipeline_batch",
        "barge_convoy",
        "marine_cargo",
        "vlcc_cargo",
    ] = "truck_tanker"
    quantity: float = Field(default=1000.0, gt=0, le=10_000_000)
    preferred_origin_id: Optional[str] = Field(default=None, max_length=120)


@router.get("/incoterms/metadata")
def get_incoterms_global_metadata(request: Request) -> dict[str, Any]:
    """Return all global FuelTrack Incoterms destination ports & hubs (196+ nodes)."""
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(f"quote_meta:{client_ip}", max_attempts=60, window_seconds=60):
        raise HTTPException(status_code=429, detail="Rate limit exceeded.", headers={"Retry-After": "60"})

    ft = get_fueltrack_client()
    raw = ft.get_incoterms_metadata()
    nodes: list[dict[str, Any]] = []
    if isinstance(raw, dict):
        if isinstance(raw.get("nodes_list"), list):
            nodes = raw["nodes_list"]
        elif isinstance(raw.get("nodes"), dict):
            nodes = list(raw["nodes"].values())

    if not nodes:
        nodes = [
            {
                "id": k,
                "name": v["name"],
                "country": v["country"],
                "region": v["region"],
                "lat": v["lat"],
                "lon": v["lon"],
                "wharfage_usd_bbl": 0.25,
            }
            for k, v in SHIPPING_DESTINATIONS.items()
        ]

    scrubbed = _scrub_upstream_obj(nodes)
    return {"status": "OK", "total": len(scrubbed), "nodes": scrubbed}


@router.get("/incoterms/origins")
def get_incoterm_commodity_origins(
    symbol: str,
    request: Request,
    incoterm: Optional[str] = None,
) -> dict[str, Any]:
    """Return strictly normalized producing states, basins, refineries, pipelines, and wells filtered by Incoterm."""
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(f"quote_orig:{client_ip}", max_attempts=60, window_seconds=60):
        raise HTTPException(status_code=429, detail="Rate limit exceeded.", headers={"Retry-After": "60"})

    clean_sym = symbol.strip()
    if not _SAFE_SYMBOL_RE.match(clean_sym):
        raise HTTPException(status_code=400, detail="Invalid symbol format.")

    ft = get_fueltrack_client()
    snapshot = ft.get_markets_snapshot()
    items = snapshot.get("items") or []
    asset = next((x for x in items if x["symbol"].upper() == clean_sym.upper()), None) or {
        "symbol": clean_sym,
        "name": clean_sym,
    }

    raw = ft.get_product_origins(clean_sym)
    upstream_origins: list[dict[str, Any]] = []
    if isinstance(raw, dict) and isinstance(raw.get("available_origins"), list):
        upstream_origins = _scrub_upstream_obj(raw["available_origins"])

    clean_origins, incoterm_summary = resolve_normalized_origins(
        asset=asset,
        upstream_origins=upstream_origins,
        incoterm=incoterm,
    )

    return {
        "status": "OK",
        "symbol": clean_sym,
        "incoterm_filter": incoterm.strip().upper() if incoterm else None,
        "supported_incoterms_summary": incoterm_summary,
        "available_origins": clean_origins,
    }


def _normalize_dest_text(text: str) -> str:
    raw = unicodedata.normalize("NFKD", str(text or ""))
    ascii_only = "".join(ch for ch in raw if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", ascii_only).strip().lower()


def _resolve_valid_fueltrack_zone_id(
    ft: Any,
    requested_zone_id: Optional[str],
    destination: str,
) -> Optional[str]:
    """Validate requested zone_id against FuelTrack's official node catalog.

    Prevents synthetic sentinel values such as 'CUSTOM_DEST' from triggering an upstream
    HTTP 400. When the requested zone_id is empty or unknown, attempts to resolve the
    best matching official FuelTrack node from the free-text destination; if none matches,
    returns None so FuelTrack geocodes the custom destination using its default pricing hub.
    """
    raw_meta = ft.get_incoterms_metadata()
    nodes: list[dict[str, Any]] = []
    if isinstance(raw_meta, dict):
        if isinstance(raw_meta.get("nodes_list"), list):
            nodes = [n for n in raw_meta["nodes_list"] if isinstance(n, dict)]
        elif isinstance(raw_meta.get("nodes"), dict):
            nodes = [n for n in raw_meta["nodes"].values() if isinstance(n, dict)]

    clean_req = (requested_zone_id or "").strip()
    is_sentinel = not clean_req or clean_req.upper() in {"CUSTOM_DEST", "CUSTOM", "AUTO", "NONE"}

    if not nodes:
        return None if is_sentinel else clean_req

    id_lookup: dict[str, str] = {}
    for n in nodes:
        nid = str(n.get("id") or "").strip()
        if nid:
            id_lookup[nid.upper()] = nid

    if not is_sentinel and clean_req.upper() in id_lookup:
        return id_lookup[clean_req.upper()]

    dest_norm = _normalize_dest_text(destination)
    if not dest_norm:
        return None

    primary_token = dest_norm.split(",")[0].strip()

    # Pass 1: exact match on node id, name, or country
    for n in nodes:
        nid = str(n.get("id") or "").strip()
        if not nid:
            continue
        n_id_norm = _normalize_dest_text(nid)
        n_name_norm = _normalize_dest_text(str(n.get("name") or ""))
        n_country_norm = _normalize_dest_text(str(n.get("country") or ""))
        if dest_norm in {n_id_norm, n_name_norm, n_country_norm}:
            return nid

    # Pass 2: token / substring match on city or port name (e.g. "miami" -> US_STATE_FL / MIAMI_RACK)
    if len(primary_token) >= 3:
        candidates: list[tuple[int, str]] = []
        for n in nodes:
            nid = str(n.get("id") or "").strip()
            if not nid:
                continue
            n_id_norm = _normalize_dest_text(nid)
            n_name_norm = _normalize_dest_text(str(n.get("name") or ""))
            n_country_norm = _normalize_dest_text(str(n.get("country") or ""))
            if primary_token in n_name_norm or primary_token in n_id_norm:
                candidates.append((0, nid))
            elif primary_token in n_country_norm:
                candidates.append((1, nid))
        if candidates:
            candidates.sort(key=lambda item: item[0])
            return candidates[0][1]

    return None


@router.post("/incoterms/calculate")
def calculate_full_incoterm_quote(body: IncotermFullQuoteRequest, request: Request) -> dict[str, Any]:
    """Run full FuelTrack Incoterm settlement, freight route geometry, and landed average quote."""
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(
        f"quote_inco:{client_ip}",
        max_attempts=max(30, settings.MARKET_RATE_LIMIT_PER_MIN),
        window_seconds=60,
    ):
        raise HTTPException(status_code=429, detail="Rate limit exceeded.", headers={"Retry-After": "60"})

    clean_sym = body.symbol.strip()
    if not _SAFE_SYMBOL_RE.match(clean_sym):
        raise HTTPException(status_code=400, detail="Invalid symbol format.")

    ft = get_fueltrack_client()
    snapshot = ft.get_markets_snapshot()
    items = snapshot.get("items") or []
    asset = next((x for x in items if x["symbol"].upper() == clean_sym.upper()), None)
    if asset is None:
        raise HTTPException(status_code=404, detail=f"Asset '{clean_sym}' not found in live FuelTrack catalog.")

    if not asset.get("is_physical_eligible"):
        raise HTTPException(
            status_code=400,
            detail="La cotización física Incoterms aplica únicamente a corrientes Oil & Gas elegibles. Utiliza Cotización por Papers.",
        )

    resolved_zone_id = _resolve_valid_fueltrack_zone_id(ft, body.zone_id, body.destination)

    payload: dict[str, Any] = {
        "commodity_id": asset["symbol"],
        "incoterm": body.incoterm,
        "destination": body.destination,
        "transport_mode": body.transport_mode,
        "lot_tier": body.lot_tier,
        "preferred_origin_id": body.preferred_origin_id,
    }
    if resolved_zone_id:
        payload["zone_id"] = resolved_zone_id
    if body.dest_lat is not None and body.dest_lon is not None:
        payload["dest_lat"] = body.dest_lat
        payload["dest_lon"] = body.dest_lon

    raw_resp = ft.calculate_incoterm_quote(payload)
    if (not isinstance(raw_resp, dict) or not isinstance(raw_resp.get("quote"), dict)) and "zone_id" in payload:
        fallback_payload = {k: v for k, v in payload.items() if k != "zone_id"}
        raw_resp = ft.calculate_incoterm_quote(fallback_payload)

    if not isinstance(raw_resp, dict) or not isinstance(raw_resp.get("quote"), dict):
        raise HTTPException(
            status_code=503,
            detail="El motor logístico Incoterms de FuelTrack no respondió temporalmente. Intenta de nuevo.",
        )

    scrubbed_quote = _scrub_upstream_obj(raw_resp["quote"])
    bd = scrubbed_quote.get("breakdown") if isinstance(scrubbed_quote.get("breakdown"), dict) else {}
    dv = scrubbed_quote.setdefault("destination_valuation", {})
    if not isinstance(dv, dict):
        dv = {}
        scrubbed_quote["destination_valuation"] = dv

    if body.preferred_origin_id and body.preferred_origin_id in MASTER_WELLS_PORTS_REFINERIES:
        fac = MASTER_WELLS_PORTS_REFINERIES[body.preferred_origin_id]
        orig_meta = dv.setdefault("origin", {})
        if not isinstance(orig_meta, dict):
            orig_meta = {}
            dv["origin"] = orig_meta
        if orig_meta.get("lat") is None or orig_meta.get("lon") is None:
            orig_meta["lat"] = fac.get("lat")
            orig_meta["lon"] = fac.get("lon")
            orig_meta.setdefault("state", fac.get("state"))
            orig_meta.setdefault("country", fac.get("country"))
            orig_meta.setdefault("name", fac.get("name"))
        if not scrubbed_quote.get("origin_node_name"):
            scrubbed_quote["origin_node_name"] = fac.get("name")

    cb = dv.get("cost_breakdown_usd_bbl") if isinstance(dv.get("cost_breakdown_usd_bbl"), dict) else {}

    unit_bbl = float(
        bd.get("final_delivered_total_inc_tax_bbl")
        or cb.get("final_delivered_total_inc_tax_bbl")
        or bd.get("total_usd_bbl")
        or asset["price"]
    )
    native_unit = str(asset.get("unit") or "USD/bbl")
    unit_scale = _bbl_to_unit_factor(native_unit)
    avg_unit_native = round(unit_bbl * unit_scale, 4)
    avg_total_usd = round(float(body.quantity) * avg_unit_native, 2)

    audit_hash = str(scrubbed_quote.get("audit_sha256") or "")
    if len(audit_hash) != 64:
        audit_hash = hashlib.sha256(
            json.dumps(
                {
                    "symbol": asset["symbol"],
                    "incoterm": body.incoterm,
                    "zone_id": body.zone_id,
                    "quantity": body.quantity,
                    "avg_unit_native": avg_unit_native,
                    "avg_total_usd": avg_total_usd,
                },
                sort_keys=True,
            ).encode("utf-8")
        ).hexdigest()

    return {
        "status": "OK",
        "symbol": asset["symbol"],
        "unit": native_unit,
        "quantity": round(float(body.quantity), 4),
        "average_estimated_unit_price": avg_unit_native,
        "average_estimated_unit_bbl": round(unit_bbl, 4),
        "average_estimated_total_usd": avg_total_usd,
        "is_average_estimate": True,
        "disclaimer": _SHIPPING_DISCLAIMER,
        "source_status": str(snapshot.get("source_status") or "LIVE"),
        "integrity_hash": audit_hash,
        "quote": scrubbed_quote,
    }


def _build_live_referential_report(
    symbol: str,
    origin_id: Optional[str] = None,
    incoterm: Optional[str] = None,
    lang: Literal["es", "en"] = "es",
) -> dict[str, Any]:
    ft = get_fueltrack_client()
    snapshot = ft.get_markets_snapshot()
    items = snapshot.get("items") or []
    asset = next((x for x in items if x["symbol"].upper() == symbol.upper()), None)
    if asset is None:
        raise HTTPException(status_code=404, detail=f"Asset '{symbol}' not found in live FuelTrack catalog.")
    if not asset.get("is_physical_eligible"):
        raise HTTPException(
            status_code=400,
            detail="Los reportes técnicos referenciales aplican exclusivamente a corrientes Oil & Gas físicas.",
        )

    origins: list[dict[str, Any]] = []
    try:
        raw_origins = ft.get_product_origins(asset["symbol"])
        upstream_list = (
            _scrub_upstream_obj(raw_origins["available_origins"])
            if isinstance(raw_origins, dict) and isinstance(raw_origins.get("available_origins"), list)
            else []
        )
        origins, _ = resolve_normalized_origins(asset=asset, upstream_origins=upstream_list)
    except Exception:
        origins, _ = resolve_normalized_origins(asset=asset, upstream_origins=[])

    return build_referential_report(
        asset=asset,
        origins=origins,
        origin_id=origin_id,
        incoterm=incoterm,
        lang=lang,
    )


@router.get("/incoterms/assay")
def get_incoterm_assay_datasheet(
    symbol: str,
    request: Request,
    response: Response,
    origin_id: Optional[str] = None,
    incoterm: Optional[str] = None,
    lang: Literal["es", "en"] = "es",
) -> dict[str, Any]:
    """Return live bilingual referential technical report datasheet for a physical commodity."""
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(f"quote_assay:{client_ip}", max_attempts=60, window_seconds=60):
        raise HTTPException(status_code=429, detail="Rate limit exceeded.", headers={"Retry-After": "60"})

    clean_sym = symbol.strip()
    if not _SAFE_SYMBOL_RE.match(clean_sym):
        raise HTTPException(status_code=400, detail="Invalid symbol format.")

    report = _build_live_referential_report(
        symbol=clean_sym,
        origin_id=origin_id,
        incoterm=incoterm,
        lang=lang,
    )
    response.headers["Cache-Control"] = "no-store"
    return {
        "status": "OK",
        "datasheet": report,
    }


@router.get("/incoterms/assay-pdf")
def get_incoterm_assay_pdf(
    symbol: str,
    request: Request,
    origin_id: Optional[str] = None,
    incoterm: Optional[str] = None,
    download: bool = False,
    lang: Literal["es", "en"] = "es",
) -> Response:
    """Generate live FuelTrack Referential Report PDF (EN or ES) tied to the real refinery, port, or hub."""
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(f"quote_assay_pdf:{client_ip}", max_attempts=60, window_seconds=60):
        raise HTTPException(status_code=429, detail="Rate limit exceeded.", headers={"Retry-After": "60"})

    clean_sym = symbol.strip()
    if not _SAFE_SYMBOL_RE.match(clean_sym):
        raise HTTPException(status_code=400, detail="Invalid symbol format.")

    report = _build_live_referential_report(
        symbol=clean_sym,
        origin_id=origin_id,
        incoterm=incoterm,
        lang=lang,
    )
    pdf_bytes = render_referential_pdf(report)
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", clean_sym)
    disposition = "attachment" if download else "inline"
    filename = f"Referential_Report_{safe_name}_EN.pdf" if lang == "en" else f"Reporte_Referencial_{safe_name}_ES.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


class QuoteSubmitRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=80)
    market_mode: Literal["physical", "digital"] = "physical"
    side: Literal["buy", "sell"] = "buy"
    quantity: float = Field(..., gt=0, le=10_000_000)
    incoterm: Optional[Literal["EXW", "FCA", "FOB", "CFR", "CIF", "DAP", "DDP"]] = "FOB"
    origin_hub: Optional[str] = Field(default=None, max_length=160)
    destination: Optional[str] = Field(default=None, max_length=160)
    transport_mode: Optional[str] = Field(default=None, max_length=40)
    executed_unit_price: Optional[float] = Field(default=None, gt=0)
    total_notional_usd: Optional[float] = Field(default=None, gt=0)
    integrity_hash: Optional[str] = Field(default=None, max_length=128)
    notes: Optional[str] = Field(default=None, max_length=2000)


class QuoteSubmitResponse(BaseModel):
    ok: bool = True
    quote_ref: str
    odoo_lead_id: int
    odoo_quote_id: Optional[int] = None
    partner_id: int
    synced_to_quote_model: bool = False
    symbol: str
    asset_name: str
    market_mode: str
    side: str
    quantity: float
    unit: str
    executed_unit_price: float
    total_notional_usd: float
    integrity_hash: str
    kyc_gate: str
    observer_mode: bool


class QuoteHistoryItem(BaseModel):
    lead_id: int
    quote_ref: str
    name: str
    expected_revenue: float
    stage: str
    team: str
    created_at: str


class QuoteHistoryListResponse(BaseModel):
    odoo_connected: bool
    total: int
    items: list[QuoteHistoryItem]


@router.post("/submit", response_model=QuoteSubmitResponse, status_code=status.HTTP_201_CREATED)
def submit_quote_to_odoo(
    body: QuoteSubmitRequest,
    request: Request,
    user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
) -> QuoteSubmitResponse:
    """Persist a verified FuelTrack quote into Odoo 19 CRM ('Trade Desk Form') and hso.fueltrack.quote when installed."""
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(f"quote_submit:{user.id}:{client_ip}", max_attempts=15, window_seconds=300):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiadas cotizaciones enviadas. Espera unos minutos.",
            headers={"Retry-After": "60"},
        )

    if not (settings.ODOO_SYNC_ENABLED and is_odoo_configured()):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Odoo quoting bridge is disabled or not configured.",
        )

    clean_sym = body.symbol.strip()
    if not _SAFE_SYMBOL_RE.match(clean_sym):
        raise HTTPException(status_code=400, detail="Invalid symbol format.")

    ft = get_fueltrack_client()
    snapshot = ft.get_markets_snapshot()
    items = snapshot.get("items") or []
    asset = next((x for x in items if x["symbol"].upper() == clean_sym.upper()), None)
    if asset is None:
        raise HTTPException(status_code=404, detail=f"Asset '{clean_sym}' not found in live FuelTrack catalog.")

    if body.market_mode == "physical" and not asset.get("is_physical_eligible"):
        raise HTTPException(
            status_code=400,
            detail="Este activo no es elegible para envío físico Oil & Gas. Cambia a Mercado Digital (Papers).",
        )

    ohlcv = ft.get_ohlcv(clean_sym, timeframe="1M")
    sox = ohlcv.get("sox404") if isinstance(ohlcv.get("sox404"), dict) else {}
    spot = float(asset["price"])
    dyn_price = float(sox.get("fueltrack_dynamic_price") or sox.get("FuelTrack_Price") or ohlcv.get("latest_price") or spot)
    gov_bench = float(sox.get("official_gov_benchmark") or spot)
    bid = float(sox.get("fueltrack_bid_price") or round(dyn_price * 0.9988, 4))
    ask = float(sox.get("fueltrack_ask_price") or round(dyn_price * 1.0012, 4))
    if bid > ask:
        bid, ask = ask, bid

    unit_px = float(body.executed_unit_price) if body.executed_unit_price else (bid if body.side == "sell" else ask)
    total_usd = (
        round(float(body.total_notional_usd), 2)
        if body.total_notional_usd
        else round(float(body.quantity) * unit_px, 2)
    )
    now_iso = str(ohlcv.get("as_of_utc") or asset.get("source_timestamp") or datetime.now(timezone.utc).isoformat())

    integrity_hash = (body.integrity_hash or "").strip()
    if len(integrity_hash) != 64:
        integrity_hash = hashlib.sha256(
            json.dumps(
                {
                    "symbol": asset["symbol"],
                    "market_mode": body.market_mode,
                    "side": body.side,
                    "quantity": body.quantity,
                    "executed_unit_price": round(unit_px, 4),
                    "total_notional_usd": total_usd,
                    "source_timestamp": now_iso,
                },
                sort_keys=True,
            ).encode("utf-8")
        ).hexdigest()

    try:
        odoo_res = create_odoo_fueltrack_quote(
            user=user,
            symbol=asset["symbol"],
            asset_name=asset["name"],
            market_mode=body.market_mode,
            side=body.side,
            quantity=round(float(body.quantity), 4),
            unit=str(asset.get("unit") or "USD/bbl"),
            incoterm=body.incoterm if body.market_mode == "physical" else None,
            executed_unit_price=round(unit_px, 4),
            total_notional_usd=total_usd,
            official_gov_benchmark=round(gov_bench, 4),
            fueltrack_dynamic_price=round(dyn_price, 4),
            bid_price=round(bid, 4),
            ask_price=round(ask, 4),
            source_timestamp=now_iso,
            integrity_hash=integrity_hash,
            origin_hub=body.origin_hub or asset.get("basin_hub"),
            destination=body.destination,
            transport_mode=body.transport_mode,
            notes=body.notes,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"No se pudo registrar la cotización en Odoo 19: {exc}",
        )

    if not user.odoo_partner_id and odoo_res.get("partner_id"):
        user.odoo_partner_id = str(odoo_res["partner_id"])
        db.add(user)
        db.commit()

    gate = (user.kyc_gate or "G0").upper()
    return QuoteSubmitResponse(
        ok=True,
        quote_ref=str(odoo_res["quote_ref"]),
        odoo_lead_id=int(odoo_res["odoo_lead_id"]),
        odoo_quote_id=odoo_res.get("odoo_quote_id"),
        partner_id=int(odoo_res["partner_id"]),
        synced_to_quote_model=bool(odoo_res.get("synced_to_quote_model")),
        symbol=asset["symbol"],
        asset_name=asset["name"],
        market_mode=body.market_mode,
        side=body.side,
        quantity=round(float(body.quantity), 4),
        unit=str(asset.get("unit") or "USD/bbl"),
        executed_unit_price=round(unit_px, 4),
        total_notional_usd=total_usd,
        integrity_hash=integrity_hash,
        kyc_gate=gate,
        observer_mode=is_observer_gate(gate),
    )


@router.get("/mine", response_model=QuoteHistoryListResponse)
def list_my_odoo_quotes(
    limit: int = Query(default=20, ge=1, le=50),
    user: User = Depends(_get_current_user),
) -> QuoteHistoryListResponse:
    """List FuelTrack quotes submitted by the authenticated trader into Odoo 19."""
    connected = bool(settings.ODOO_SYNC_ENABLED and is_odoo_configured())
    if not connected:
        return QuoteHistoryListResponse(odoo_connected=False, total=0, items=[])

    try:
        rows = list_odoo_user_quotes(email=user.email, partner_id=user.odoo_partner_id, limit=limit)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="No se pudieron consultar tus cotizaciones en Odoo 19.",
        )
    return QuoteHistoryListResponse(
        odoo_connected=True,
        total=len(rows),
        items=[QuoteHistoryItem(**r) for r in rows],
    )
