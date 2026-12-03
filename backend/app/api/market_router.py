"""FastAPI router for FuelTrack markets (Physical vs All), OHLCV history, news, and pipeline telemetry."""
from __future__ import annotations

import asyncio
import json
import re
import time
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.responses import StreamingResponse

from app.auth.rate_limit import check_rate_limit
from app.config import settings
from app.integrations.fueltrack.client import get_fueltrack_client
from app.integrations.fueltrack.schemas import (
    MarketCounts,
    MarketOverviewResponse,
    NewsResponse,
    OhlcvResponse,
)

router = APIRouter(tags=["Markets & News"])

_SAFE_SYMBOL_RE = re.compile(r"^[A-Za-z0-9 .,_=/()&+:^-]{1,80}$")


def _enforce_rate_limit(request: Request, bucket: str, max_per_min: int) -> None:
    client_ip = request.client.host if request.client else "unknown"
    key = f"mkt:{bucket}:{client_ip}"
    if not check_rate_limit(key, max_attempts=max_per_min, window_seconds=60):
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded for market data endpoint. Please retry shortly.",
            headers={"Retry-After": "60"},
        )


def _validate_symbol(symbol: str) -> str:
    clean = symbol.strip()
    if not clean or ".." in clean or not _SAFE_SYMBOL_RE.match(clean):
        raise HTTPException(status_code=400, detail="Invalid market symbol format.")
    return clean


@router.get("/markets/overview", response_model=MarketOverviewResponse)
def markets_overview(
    request: Request,
    response: Response,
    scope: Literal["all", "physical"] = Query("physical"),
    category: Optional[str] = Query(None, max_length=80),
    source: Optional[str] = Query(None, max_length=60),
    search: Optional[str] = Query(None, max_length=80),
    limit: int = Query(200, ge=1, le=1000),
) -> MarketOverviewResponse:
    """Return cached markets overview with instant in-RAM filtering for Physical Oil & Gas vs All."""
    _enforce_rate_limit(request, "overview", settings.MARKET_RATE_LIMIT_PER_MIN)
    client = get_fueltrack_client()
    snapshot = client.get_markets_snapshot()

    all_items = [dict(item, source="FuelTrack Price") for item in snapshot["items"]]
    physical_items = [item for item in all_items if item["is_physical_eligible"]]
    scoped_items = physical_items if scope == "physical" else all_items

    categories = sorted({item["category"] for item in scoped_items if item.get("category")})
    sources = ["FuelTrack Price"] if scoped_items else []

    filtered = scoped_items
    if category and category.strip().lower() not in ("all", "todos", ""):
        cat_l = category.strip().lower()
        filtered = [item for item in filtered if item["category"].lower() == cat_l]

    if source and source.strip().lower() not in ("all", "todos", ""):
        src_l = source.strip().lower()
        filtered = [item for item in filtered if item["source"].lower() == src_l]

    if search and search.strip():
        q = search.strip().lower()
        filtered = [
            item
            for item in filtered
            if q in item["symbol"].lower()
            or q in item["name"].lower()
            or q in item["category"].lower()
            or (item.get("basin_hub") and q in str(item["basin_hub"]).lower())
        ]

    counts = MarketCounts(
        all=len(all_items),
        physical=len(physical_items),
        filtered=len(filtered),
        crude_oil=sum(1 for item in physical_items if item.get("physical_group") == "Crude Oil"),
        natural_gas=sum(1 for item in physical_items if item.get("physical_group") == "Natural Gas & NGLs"),
        refined_fuels=sum(1 for item in physical_items if item.get("physical_group") == "Refined Fuels"),
    )

    response.headers["X-Cache"] = snapshot["cache_status"]
    response.headers["X-Source-Status"] = snapshot["source_status"]
    response.headers["Cache-Control"] = "public, max-age=15, stale-while-revalidate=60"

    return MarketOverviewResponse(
        source_status=snapshot["source_status"],
        cache_status=snapshot["cache_status"],
        as_of_utc=snapshot["as_of_utc"],
        scope=scope,
        counts=counts,
        categories=categories,
        sources=sources,
        benchmarks=[dict(item, source="FuelTrack Price") for item in snapshot["benchmarks"][:4]],
        items=filtered[:limit],
    )


@router.get("/markets/health")
def markets_health(request: Request) -> dict:
    """Return pipeline cache and circuit-breaker telemetry (zero secrets exposed)."""
    _enforce_rate_limit(request, "health", settings.MARKET_RATE_LIMIT_PER_MIN)
    return get_fueltrack_client().health()


_TimeframeParam = Literal[
    "1W", "1M", "3M", "6M", "1Y", "ALL", "5m", "15m", "1h", "5M", "15M", "1H"
]


@router.get("/markets/ohlcv", response_model=OhlcvResponse)
def markets_ohlcv_query(
    request: Request,
    response: Response,
    symbol: str = Query(..., min_length=1, max_length=80),
    timeframe: _TimeframeParam = Query("1M"),
) -> OhlcvResponse:
    """Return cached OHLCV/historical price series via query parameter."""
    _enforce_rate_limit(request, "ohlcv", max(30, settings.MARKET_RATE_LIMIT_PER_MIN // 2))
    clean_sym = _validate_symbol(symbol)
    data = get_fueltrack_client().get_ohlcv(symbol=clean_sym, timeframe=timeframe)
    response.headers["X-Cache"] = data["cache_status"]
    response.headers["X-Source-Status"] = data["source_status"]
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=60"
    return OhlcvResponse(**data)


@router.get("/markets/ohlcv/{symbol:path}", response_model=OhlcvResponse)
def markets_ohlcv_path(
    symbol: str,
    request: Request,
    response: Response,
    timeframe: _TimeframeParam = Query("1M"),
) -> OhlcvResponse:
    """Return cached OHLCV/historical price series via path parameter."""
    return markets_ohlcv_query(request=request, response=response, symbol=symbol, timeframe=timeframe)


@router.get("/markets/stream/{symbol:path}")
async def markets_live_stream(
    symbol: str,
    request: Request,
    timeframe: _TimeframeParam = Query("1M"),
) -> StreamingResponse:
    """Stream real FuelTrack snapshot & latest historical candle updates over SSE backed by SWR cache."""
    _enforce_rate_limit(request, "stream", max(30, settings.MARKET_RATE_LIMIT_PER_MIN // 2))
    clean_sym = _validate_symbol(symbol)
    client = get_fueltrack_client()

    async def _event_generator():
        while not await request.is_disconnected():
            data = await asyncio.to_thread(client.get_ohlcv, clean_sym, timeframe)
            pts = data.get("points") or []
            last_candle = pts[-1] if pts else None
            payload = {
                "symbol": data.get("symbol", clean_sym),
                "timeframe": data.get("timeframe", "1M"),
                "source_status": data.get("source_status", "SOURCE_UNAVAILABLE"),
                "as_of_utc": data.get("as_of_utc"),
                "latest_price": data.get("latest_price"),
                "change_pct": data.get("change_pct"),
                "candle_interval_seconds": int(data.get("candle_interval_seconds") or 86400),
                "next_close_in_seconds": 0,
                "sox404": data.get("sox404"),
                "last_candle": last_candle,
            }
            yield f"data: {json.dumps(payload, default=str)}\n\n"
            try:
                await asyncio.sleep(10)
            except asyncio.CancelledError:
                break

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/markets/forward-curve/{symbol:path}")
def markets_forward_curve(symbol: str, request: Request) -> dict:
    """Return cached FuelTrack forward curve metadata for a commodity symbol."""
    _enforce_rate_limit(request, "forward", settings.MARKET_RATE_LIMIT_PER_MIN)
    clean_sym = _validate_symbol(symbol)
    return get_fueltrack_client().get_forward_curve(clean_sym)


@router.get("/news", response_model=NewsResponse)
def market_news(
    request: Request,
    response: Response,
    limit: int = Query(30, ge=1, le=60),
    category: Optional[str] = Query(None, max_length=80),
    search: Optional[str] = Query(None, max_length=80),
) -> NewsResponse:
    """Return cached FuelTrack energy market news with in-RAM category & search filtering."""
    _enforce_rate_limit(request, "news", settings.MARKET_RATE_LIMIT_PER_MIN)
    data = get_fueltrack_client().get_news(limit=limit, category=category, search=search)
    response.headers["X-Cache"] = data["cache_status"]
    response.headers["X-Source-Status"] = data["source_status"]
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=120"
    return NewsResponse(**data)


@router.get("/desk/market/prices")
def desk_ticker_prices(request: Request, response: Response) -> dict:
    """Endpoint compatible con el Live Ticker de hso_website_public en Odoo 19 (fuente exclusiva FuelTrack)."""
    _enforce_rate_limit(request, "ticker", settings.MARKET_RATE_LIMIT_PER_MIN)
    snapshot = get_fueltrack_client().get_markets_snapshot()
    is_stale = snapshot["source_status"] != "LIVE"
    as_of = snapshot["as_of_utc"]
    ticker_items = []
    for item in snapshot["items"][:12]:
        raw_unit = str(item.get("unit") or "BBL").upper()
        unit = "GAL" if "GAL" in raw_unit else ("MT" if "MT" in raw_unit else "BBL")
        ticker_items.append(
            {
                "symbol": item["symbol"],
                "name": item["name"],
                "category": item.get("category") or "Crude",
                "price": f"{float(item.get('price') or 0.0):.2f}",
                "change_pct": float(item.get("change_pct") or 0.0),
                "unit": unit,
                "currency": "USD",
                "source": "FuelTrack",
                "timestamp_utc": as_of,
                "is_stale": is_stale,
            }
        )
    response.headers["X-Cache"] = snapshot["cache_status"]
    response.headers["X-Source-Status"] = snapshot["source_status"]
    return {"items": ticker_items, "is_stale": is_stale, "source": "FuelTrack"}
