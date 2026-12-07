"""Unit and concurrency tests for FuelTrack anti-saturation pipeline, physical filtering, OHLCV, and news."""
from __future__ import annotations

import os
import sys
import threading
import time
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("DEBUG", "true")
os.environ.setdefault("DATABASE_URL", "sqlite:///./test_hso_trading.db")
os.environ["FUELTRACK_ENABLE_BG_POLLER"] = "false"

from app.auth.rate_limit import reset_rate_limits  # noqa: E402
from app.config import settings  # noqa: E402
from app.integrations.fueltrack.client import FuelTrackClient, reset_fueltrack_client  # noqa: E402
from app.main import create_app  # noqa: E402


def _make_mock_client(handler, secret: str = "test_secret_ft_key_xyz") -> FuelTrackClient:
    transport = httpx.MockTransport(handler)
    http_client = httpx.Client(transport=transport, timeout=httpx.Timeout(connect=2.0, read=5.0, write=2.0, pool=2.0))
    return FuelTrackClient(
        base_url="https://mock-fueltrack.local/api/v1",
        api_key=secret,
        http_client=http_client,
    )


def test_single_flight_coalescing_under_concurrency() -> None:
    call_counts = {"prices": 0, "sovereign": 0}
    lock = threading.Lock()

    def handler(request: httpx.Request) -> httpx.Response:
        time.sleep(0.05)
        with lock:
            if request.url.path.endswith("/public/prices"):
                call_counts["prices"] += 1
                return httpx.Response(
                    200,
                    json={
                        "data": [
                            {"ticker": "CL=F", "name": "WTI Crude Oil", "price": 71.25, "change_pct": 1.2, "category": "Crude Oil", "source": "Yahoo", "unit": "USD/bbl"},
                            {"ticker": "BTC-USD", "name": "Bitcoin", "price": 94000.0, "change_pct": -0.5, "category": "Crypto", "source": "Yahoo", "unit": "USD"},
                        ]
                    },
                )
            if request.url.path.endswith("/logistics/physical-orders/crude-and-gas"):
                call_counts["sovereign"] += 1
                return httpx.Response(
                    200,
                    json={
                        "data": [
                            {"ft_code": "FT-CRU-WTI-CUSH", "name": "WTI Cushing Physical", "price": 71.40, "category": "Crude Oil", "basin_hub": "Cushing, OK", "country": "United States"},
                        ]
                    },
                )
        return httpx.Response(404, json={"detail": "not found"})

    client = _make_mock_client(handler)
    results: list[dict] = []
    res_lock = threading.Lock()
    barrier = threading.Barrier(25)

    def worker() -> None:
        barrier.wait()
        snap = client.get_markets_snapshot()
        with res_lock:
            results.append(snap)

    threads = [threading.Thread(target=worker) for _ in range(25)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=10)

    assert len(results) == 25
    assert call_counts["prices"] == 1
    assert call_counts["sovereign"] == 1
    assert all(r["source_status"] == "LIVE" for r in results)


def test_stale_fallback_and_cold_source_unavailable() -> None:
    should_fail = {"flag": False}

    def handler(request: httpx.Request) -> httpx.Response:
        if should_fail["flag"]:
            return httpx.Response(503, json={"detail": "upstream unavailable"})
        if request.url.path.endswith("/public/prices"):
            return httpx.Response(
                200,
                json={"data": [{"ticker": "BZ=F", "name": "Brent Crude", "price": 75.1, "category": "Crude Oil", "source": "Yahoo", "unit": "USD/bbl"}]},
            )
        if path.endswith("/logistics/quote"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "quote_hash_sha256": "a" * 64,
                    "origin_refinery": {"name": "Primary Origin Hub: Cushing Hub, OK"},
                    "logistics": {
                        "transport_mode": "MARITIME",
                        "route_distance_miles": 412.5,
                        "transit_time_estimated": "2.4 días marítimos",
                        "regulatory_basis": "Indexado a tarifa EIA Diésel Vivo & DTN",
                    },
                    "cost_breakdown_per_barrel": {
                        "freight_tariff": 3.50,
                        "eia_fuel_surcharge": 0.25,
                        "terminal_handling_fee": 0.30,
                        "transit_shrinkage_loss": 0.10,
                        "total_regional_taxes_bbl": 0.80,
                    },
                },
            )
        if path.endswith("/incoterms/metadata"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "nodes_list": [
                        {"id": "HOUSTON_USGC", "name": "Houston Ship Channel (PADD 3)", "country": "United States", "region": "North America", "lat": 29.74, "lon": -95.28, "wharfage_usd_bbl": 0.25},
                        {"id": "ROTTERDAM_ARA", "name": "Port of Rotterdam", "country": "Netherlands", "region": "Europe", "lat": 51.92, "lon": 4.47, "wharfage_usd_bbl": 0.35},
                    ],
                },
            )
        if path.endswith("/logistics/product-origins"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "available_origins": [
                        {"id": "CUSHING_OK", "name": "Enterprise Cushing Tankage", "state": "Oklahoma", "facility_type": "FCA Pipeline Hub", "operator": "Enterprise Products", "fob_diff_usd_bbl": 0.0},
                        {"id": "HOUSTON_MEH", "name": "Magellan East Houston MEH", "state": "Texas", "facility_type": "FOB Marine Terminal", "operator": "Magellan / ONEOK", "fob_diff_usd_bbl": 1.15},
                    ],
                },
            )
        if path.endswith("/incoterms/quote"):
            return httpx.Response(
                200,
                json={
                    "status": "OK",
                    "quote": {
                        "quote_id": "QT-FT-001",
                        "timestamp": "2026-12-03T16:50:00Z",
                        "commodity_id": "FT-CRU-WTI-CUSH",
                        "commodity_name": "WTI Cushing",
                        "commodity_category": "Crude Oil",
                        "platts_code": "PCAAT00",
                        "platts_benchmark": 86.0,
                        "incoterm": "CIF",
                        "zone_id": "ROTTERDAM_ARA",
                        "zone_name": "Rotterdam, Netherlands",
                        "zone_country": "Netherlands",
                        "audit_sha256": "b" * 64,
                        "breakdown": {
                            "benchmark_base_usd_bbl": 87.03,
                            "origin_diff_usd_bbl": 1.15,
                            "pipeline_gathering_usd_bbl": 0.45,
                            "wharfage_handling_usd_bbl": 0.25,
                            "freight_transport_usd_bbl": 3.40,
                            "fuel_surcharge_usd_bbl": 0.22,
                            "destination_terminal_usd_bbl": 0.30,
                            "cargo_insurance_usd_bbl": 0.16,
                            "transit_shrinkage_usd_bbl": 0.17,
                            "final_delivered_total_inc_tax_bbl": 93.13,
                            "total_usd_bbl": 93.13,
                        },
                        "prices": {"usd_bbl": 93.13, "usd_mt": 682.64, "usd_gal": 2.2174, "usd_liter": 0.5858},
                        "destination_valuation": {
                            "origin": {"lat": 35.98, "lon": -96.76},
                            "destination": {"resolved_name": "Rotterdam, Netherlands", "country": "Netherlands", "lat": 51.92, "lon": 4.47},
                            "logistics": {"transport_mode": "ocean_tanker", "route_distance_miles": 4980.0, "transit_time_estimated": "14 días", "regulatory_basis": "Tarifa EIA & Platts Maritime"},
                        },
                    },
                },
            )
        if path.endswith("/incoterms/assay-datasheet"):
            return httpx.Response(
                200,
                json={
                    "status": "OK",
                    "datasheet": {
                        "commodity_id": "FT-CRU-WTI-CUSH",
                        "commodity_name": "WTI Cushing",
                        "batch_number": "BATCH-WTI-2026",
                        "refinery_or_terminal": "Cushing Hub",
                        "operating_company": "FuelTrack Terminal",
                        "laboratory": "FuelTrack Lab Services",
                        "sample_date": "2026-12-03",
                        "bulletin_title": "Assay Oficial",
                        "assay_sha256": "c" * 64,
                        "astm_standards": [{"property": "API Gravity", "method": "ASTM D4052", "specification": "38-42", "result": "39.6", "status": "CONFORME"}],
                        "distillation_cuts": [{"fraction": "Naphtha", "temp_range": "30-180°C", "yield_vol_pct": 28.5, "yield_wt_pct": 24.2}],
                    },
                },
            )
        if path.endswith("/incoterms/assay-pdf"):
            return httpx.Response(200, content=b"%PDF-1.4\n%Mock Official FuelTrack Assay PDF\n%%EOF", headers={"content-type": "application/pdf"})
        return httpx.Response(404, json={})

    client = _make_mock_client(handler)

    # Cold failure -> SOURCE_UNAVAILABLE with zero synthetic data
    should_fail["flag"] = True
    cold = client.get_markets_snapshot()
    assert cold["source_status"] == "SOURCE_UNAVAILABLE"
    assert cold["items"] == []

    # Reset breaker + cache, populate once, then expire fresh_until to force fallback to stale
    client = _make_mock_client(handler)
    should_fail["flag"] = False
    live = client.get_markets_snapshot()
    assert live["source_status"] == "LIVE"
    assert len(live["items"]) == 1

    with client._cache._lock:  # type: ignore[attr-defined]
        entry = client._cache._entries["markets:snapshot"]  # type: ignore[attr-defined]
        entry.fresh_until = 0.0
        entry.stale_until = 0.0

    should_fail["flag"] = True
    fallback = client.get_markets_snapshot()
    assert fallback["source_status"] == "STALE"
    assert len(fallback["items"]) == 1
    assert fallback["items"][0]["symbol"] == "BZ=F"


def test_physical_vs_all_filtering_ohlcv_news_and_secret_safety() -> None:
    reset_rate_limits()
    upstream_hits = {"news": 0, "ohlcv": 0, "history": 0}
    secret_val = "ftrack_super_secret_do_not_leak_999"

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("x-api-key") == secret_val
        assert request.headers.get("X-FuelTrack-Api-Key") == secret_val
        p = request.url.path
        if p.endswith("/public/prices"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"ticker": "CL=F", "name": "WTI Crude Oil", "price": 70.5, "change_pct": 0.85, "category": "Crude Oil", "source": "Yahoo", "unit": "USD/bbl"},
                        {"ticker": "NG=F", "name": "Henry Hub Natural Gas", "price": 3.12, "change_pct": 1.5, "category": "Natural Gas", "source": "Yahoo", "unit": "USD/MMBtu"},
                        {"ticker": "DDFUELUSGULF", "name": "ULSD Diesel (U.S. Gulf Coast)", "price": 3.62, "change_pct": -1.2, "category": "Destilados", "source": "FRED", "unit": "USD/gal"},
                        {"ticker": "GASREGCOVW", "name": "Regular Gasoline (U.S.)", "price": 2.95, "change_pct": 0.4, "category": "Gasolinas", "source": "EIA", "unit": "USD/gal"},
                        {"ticker": "BTC-USD", "name": "Bitcoin USD", "price": 95000.0, "change_pct": -1.1, "category": "Crypto", "source": "Yahoo", "unit": "USD"},
                        {"ticker": "GC=F", "name": "Gold Futures", "price": 2650.0, "change_pct": 0.2, "category": "Metals", "source": "Yahoo", "unit": "USD/oz"},
                        {"ticker": "XLE", "name": "Energy Select Sector SPDR Fund", "price": 92.4, "change_pct": 0.4, "category": "Energy", "source": "Yahoo", "unit": "USD"},
                    ]
                },
            )
        if p.endswith("/logistics/physical-orders/crude-and-gas"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"ft_code": "FT-CRU-WTI-CUSH", "name": "West Texas Intermediate Crude - Cushing", "price": 70.55, "category": "Crude Oil", "api": 39.6, "sulfur_pct": 0.24, "basin_hub": "Cushing Hub, OK", "country": "United States"},
                        {"ft_code": "FT-CRU-MRY-JOSE", "name": "Merey 16 Heavy Sour - Terminal Jose", "price": 62.10, "category": "Crude Oil", "api": 16.0, "sulfur_pct": 3.4, "basin_hub": "Jose Terminal", "country": "Venezuela"},
                    ]
                },
            )
        if "/public/ohlcv/" in p:
            upstream_hits["ohlcv"] += 1
            if p.endswith("/FT-FALLBACK"):
                return httpx.Response(
                    200,
                    json={"data": [{"time": 1796083200, "open": 80.0, "high": 82.0, "low": 79.5, "close": 81.5, "volume": 1000}]},
                )
            return httpx.Response(404, json={"detail": "not found"})
        if p.endswith("/public/prices/history"):
            upstream_hits["history"] += 1
            if request.url.params.get("ticker") == "FT-FALLBACK":
                return httpx.Response(200, json={"items": [], "chart_items": []})
            return httpx.Response(
                200,
                json={
                    "chart_items": [
                        {"publication_date": "1990-01-02", "price_value": 22.4, "price_low": None, "price_high": None},
                        {"publication_date": "2020-04-20", "price_value": 18.2, "price_low": 17.5, "price_high": 19.0},
                    ],
                    "items": [
                        {"publication_date": "2026-11-28", "price_value": 69.5, "price_low": 68.9, "price_high": 70.1},
                        {"publication_date": "2026-11-29", "price_value": 70.0, "price_low": 69.4, "price_high": 70.4},
                        {"publication_date": "2026-12-01", "price_value": 70.5, "price_low": 69.8, "price_high": 71.0},
                    ],
                },
            )
        if p.endswith("/public/news"):
            upstream_hits["news"] += 1
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "id": "n-1",
                            "title": "Gulf Coast Crude Exports Rise",
                            "summary": "Physical flows strengthen at Houston terminals.",
                            "url": "https://example.com/news/1",
                            "publisher": "EIA",
                            "category": "Crude Oil",
                            "published_at": "2026-12-01T10:00:00Z",
                        },
                        {
                            "id": "n-2",
                            "title": "Unsafe Link Test",
                            "summary": "Malicious URI should be stripped.",
                            "url": "javascript:alert(1)",
                            "publisher": "Test",
                            "category": "Natural Gas & LNG",
                            "published_at": "2026-12-01T09:00:00Z",
                        },
                    ]
                },
            )
        if path.endswith("/logistics/quote"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "quote_hash_sha256": "a" * 64,
                    "origin_refinery": {"name": "Primary Origin Hub: Cushing Hub, OK"},
                    "logistics": {
                        "transport_mode": "MARITIME",
                        "route_distance_miles": 412.5,
                        "transit_time_estimated": "2.4 días marítimos",
                        "regulatory_basis": "Indexado a tarifa EIA Diésel Vivo & DTN",
                    },
                    "cost_breakdown_per_barrel": {
                        "freight_tariff": 3.50,
                        "eia_fuel_surcharge": 0.25,
                        "terminal_handling_fee": 0.30,
                        "transit_shrinkage_loss": 0.10,
                        "total_regional_taxes_bbl": 0.80,
                    },
                },
            )
        if path.endswith("/incoterms/metadata"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "nodes_list": [
                        {"id": "HOUSTON_USGC", "name": "Houston Ship Channel (PADD 3)", "country": "United States", "region": "North America", "lat": 29.74, "lon": -95.28, "wharfage_usd_bbl": 0.25},
                        {"id": "ROTTERDAM_ARA", "name": "Port of Rotterdam", "country": "Netherlands", "region": "Europe", "lat": 51.92, "lon": 4.47, "wharfage_usd_bbl": 0.35},
                    ],
                },
            )
        if path.endswith("/logistics/product-origins"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "available_origins": [
                        {"id": "CUSHING_OK", "name": "Enterprise Cushing Tankage", "state": "Oklahoma", "facility_type": "FCA Pipeline Hub", "operator": "Enterprise Products", "fob_diff_usd_bbl": 0.0},
                        {"id": "HOUSTON_MEH", "name": "Magellan East Houston MEH", "state": "Texas", "facility_type": "FOB Marine Terminal", "operator": "Magellan / ONEOK", "fob_diff_usd_bbl": 1.15},
                    ],
                },
            )
        if path.endswith("/incoterms/quote"):
            return httpx.Response(
                200,
                json={
                    "status": "OK",
                    "quote": {
                        "quote_id": "QT-FT-001",
                        "timestamp": "2026-12-03T16:50:00Z",
                        "commodity_id": "FT-CRU-WTI-CUSH",
                        "commodity_name": "WTI Cushing",
                        "commodity_category": "Crude Oil",
                        "platts_code": "PCAAT00",
                        "platts_benchmark": 86.0,
                        "incoterm": "CIF",
                        "zone_id": "ROTTERDAM_ARA",
                        "zone_name": "Rotterdam, Netherlands",
                        "zone_country": "Netherlands",
                        "audit_sha256": "b" * 64,
                        "breakdown": {
                            "benchmark_base_usd_bbl": 87.03,
                            "origin_diff_usd_bbl": 1.15,
                            "pipeline_gathering_usd_bbl": 0.45,
                            "wharfage_handling_usd_bbl": 0.25,
                            "freight_transport_usd_bbl": 3.40,
                            "fuel_surcharge_usd_bbl": 0.22,
                            "destination_terminal_usd_bbl": 0.30,
                            "cargo_insurance_usd_bbl": 0.16,
                            "transit_shrinkage_usd_bbl": 0.17,
                            "final_delivered_total_inc_tax_bbl": 93.13,
                            "total_usd_bbl": 93.13,
                        },
                        "prices": {"usd_bbl": 93.13, "usd_mt": 682.64, "usd_gal": 2.2174, "usd_liter": 0.5858},
                        "destination_valuation": {
                            "origin": {"lat": 35.98, "lon": -96.76},
                            "destination": {"resolved_name": "Rotterdam, Netherlands", "country": "Netherlands", "lat": 51.92, "lon": 4.47},
                            "logistics": {"transport_mode": "ocean_tanker", "route_distance_miles": 4980.0, "transit_time_estimated": "14 días", "regulatory_basis": "Tarifa EIA & Platts Maritime"},
                        },
                    },
                },
            )
        if path.endswith("/incoterms/assay-datasheet"):
            return httpx.Response(
                200,
                json={
                    "status": "OK",
                    "datasheet": {
                        "commodity_id": "FT-CRU-WTI-CUSH",
                        "commodity_name": "WTI Cushing",
                        "batch_number": "BATCH-WTI-2026",
                        "refinery_or_terminal": "Cushing Hub",
                        "operating_company": "FuelTrack Terminal",
                        "laboratory": "FuelTrack Lab Services",
                        "sample_date": "2026-12-03",
                        "bulletin_title": "Assay Oficial",
                        "assay_sha256": "c" * 64,
                        "astm_standards": [{"property": "API Gravity", "method": "ASTM D4052", "specification": "38-42", "result": "39.6", "status": "CONFORME"}],
                        "distillation_cuts": [{"fraction": "Naphtha", "temp_range": "30-180°C", "yield_vol_pct": 28.5, "yield_wt_pct": 24.2}],
                    },
                },
            )
        return httpx.Response(404, json={})

    client = _make_mock_client(handler, secret=secret_val)
    reset_fueltrack_client(client)
    try:
        app = create_app()
        with TestClient(app) as tc:
            # 1. Physical scope excludes Merey, refined fuels (Diesel/Gasoline), BTC, Gold, and XLE ETF
            resp_phys = tc.get("/api/markets/overview?scope=physical")
            assert resp_phys.status_code == 200
            phys_data = resp_phys.json()
            phys_syms = {item["symbol"] for item in phys_data["items"]}
            assert {"FT-CRU-WTI-CUSH", "CL=F", "NG=F"} == phys_syms
            assert "FT-CRU-MRY-JOSE" not in phys_syms
            assert "DDFUELUSGULF" not in phys_syms
            assert "GASREGCOVW" not in phys_syms
            assert "BTC-USD" not in phys_syms
            assert "GC=F" not in phys_syms
            assert "XLE" not in phys_syms
            assert set(phys_data["categories"]) == {"Crude Oil", "Natural Gas & NGLs"}
            assert phys_data["counts"]["physical"] == 3
            assert phys_data["counts"]["all"] == 9

            # 2. All scope includes everything and hits RAM cache (X-Cache: HIT)
            resp_all = tc.get("/api/markets/overview?scope=all")
            assert resp_all.status_code == 200
            assert resp_all.headers.get("X-Cache") == "HIT"
            all_syms = {item["symbol"] for item in resp_all.json()["items"]}
            assert {"BTC-USD", "GC=F", "XLE", "CL=F", "NG=F", "FT-CRU-WTI-CUSH", "FT-CRU-MRY-JOSE", "DDFUELUSGULF", "GASREGCOVW"} == all_syms

            # 3. Primary multi-year /public/prices/history (`price_value` + `chart_items`) + cached slice + /public/ohlcv fallback
            r_ohlcv_all = tc.get("/api/markets/ohlcv?symbol=WTI&timeframe=ALL")
            r_ohlcv_1m = tc.get("/api/markets/ohlcv?symbol=WTI&timeframe=1M")
            r_ohlcv_fb = tc.get("/api/markets/ohlcv?symbol=FT-FALLBACK&timeframe=1M")
            assert r_ohlcv_all.status_code == 200
            assert r_ohlcv_1m.status_code == 200
            assert r_ohlcv_fb.status_code == 200
            assert len(r_ohlcv_all.json()["points"]) == 5
            assert r_ohlcv_all.json()["points"][0]["date"] == "1990-01-02"
            assert len(r_ohlcv_1m.json()["points"]) == 3
            assert r_ohlcv_1m.headers.get("X-Cache") == "HIT"
            assert len(r_ohlcv_fb.json()["points"]) == 1
            assert upstream_hits["history"] == 2
            assert upstream_hits["ohlcv"] == 1

            # 4. News normalization + JS URI stripping + single upstream call across filters
            r_news_1 = tc.get("/api/news?limit=10")
            r_news_2 = tc.get("/api/news?category=Crude%20Oil&search=Gulf")
            assert r_news_1.status_code == 200
            assert r_news_2.status_code == 200
            assert upstream_hits["news"] == 1
            news_items = r_news_1.json()["items"]
            assert len(news_items) == 2
            assert news_items[0]["url"] == "https://example.com/news/1"
            assert news_items[1]["url"] == ""
            assert len(news_items[0]["integrity_hash"]) == 64

            # 5. Health telemetry never leaks API key
            r_health = tc.get("/api/markets/health")
            assert r_health.status_code == 200
            assert secret_val not in r_health.text
    finally:
        reset_fueltrack_client(None)


def test_market_rate_limiting_returns_429() -> None:
    reset_rate_limits()
    orig_limit = settings.MARKET_RATE_LIMIT_PER_MIN
    settings.MARKET_RATE_LIMIT_PER_MIN = 2
    client = _make_mock_client(
        lambda _req: httpx.Response(200, json={"data": []})
    )
    reset_fueltrack_client(client)
    try:
        app = create_app()
        with TestClient(app) as tc:
            assert tc.get("/api/markets/overview").status_code == 200
            assert tc.get("/api/markets/overview").status_code == 200
            r3 = tc.get("/api/markets/overview")
            assert r3.status_code == 429
            assert r3.headers.get("Retry-After") == "60"
    finally:
        settings.MARKET_RATE_LIMIT_PER_MIN = orig_limit
        reset_fueltrack_client(None)
        reset_rate_limits()


def test_sovereign_156_pure_fueltrack_standard_no_eia_fred() -> None:
    reset_rate_limits()

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/logistics/physical-orders/sovereign-156"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "ft_code": "FT-CRU-WTI-CUSH",
                            "clean_name": "West Texas Intermediate Crude - Cushing Hub",
                            "fueltrack_price": 87.77,
                            "native_unit": "USD/bbl",
                            "gov_public_anchor": "FuelTrack Internal",
                            "hub_market": "Cushing Hub, OK",
                            "api_gravity": 39.6,
                            "sulfur_pct": 0.24,
                        },
                        {
                            "ft_code": "FT-CRU-MRY-JOSE",
                            "clean_name": "Merey 16 Heavy Sour - Terminal Jose",
                            "fueltrack_price": 62.10,
                            "native_unit": "USD/bbl",
                            "hub_market": "Jose Terminal",
                        },
                        {
                            "ft_code": "FT-NG-HH-LA",
                            "clean_name": "Pipeline Dry Natural Gas - Henry Hub",
                            "fueltrack_price": 3.67,
                            "native_unit": "USD/MMBtu",
                            "hub_market": "Henry Hub, LA",
                        },
                        {
                            "ft_code": "FT-NGL-NATG-MB",
                            "clean_name": "Natural Gasoline C5+ Condensate - Mont Belvieu",
                            "fueltrack_price": 2.86,
                            "native_unit": "USD/gal",
                            "hub_market": "Mont Belvieu, TX",
                        },
                        {
                            "ft_code": "FT-GAS-RBOB-87-NYH",
                            "clean_name": "Reformulated Gasoline Blendstock RBOB 87 - NYH",
                            "fueltrack_price": 2.45,
                            "native_unit": "USD/gal",
                            "hub_market": "New York Harbor",
                        },
                    ]
                },
            )
        if path.endswith("/public/prices"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"ticker": "DCOILWTICO", "name": "WTI", "price": 87.77, "change_pct": 1.57},
                        {"ticker": "DHHNGSP", "name": "Henry Hub", "price": 3.67, "change_pct": 10.44},
                        {"ticker": "GASREGCOVW", "name": "Reg Gas", "price": 3.413, "change_pct": 0.95},
                        {"ticker": "GASREGNYH", "name": "Reg NYH", "price": 2.453, "change_pct": -0.85},
                    ]
                },
            )
        if path.endswith("/public/prices/history"):
            tk = request.url.params.get("ticker")
            if tk == "DCOILWTICO":
                return httpx.Response(
                    200,
                    json={
                        "items": [
                            {"publication_date": "2026-12-01", "price_value": 86.41},
                            {"publication_date": "2026-12-02", "price_value": 87.77},
                        ]
                    },
                )
            if tk == "DHHNGSP":
                return httpx.Response(
                    200,
                    json={
                        "items": [
                            {"publication_date": "2026-12-01", "price_value": 3.32},
                            {"publication_date": "2026-12-02", "price_value": 3.67},
                        ]
                    },
                )
        return httpx.Response(404, json={"detail": "not found"})

    client = _make_mock_client(handler)
    reset_fueltrack_client(client)
    try:
        app = create_app()
        with TestClient(app) as tc:
            r_phys = tc.get("/api/markets/overview?scope=physical")
            assert r_phys.status_code == 200
            phys_items = r_phys.json()["items"]
            phys_syms = {it["symbol"] for it in phys_items}
            assert phys_syms == {"FT-CRU-WTI-CUSH", "FT-NG-HH-LA", "FT-NGL-NATG-MB"}
            assert "FT-CRU-MRY-JOSE" not in phys_syms
            assert "FT-GAS-RBOB-87-NYH" not in phys_syms

            r_all = tc.get("/api/markets/overview?scope=all")
            assert r_all.status_code == 200
            all_items = r_all.json()["items"]
            assert len(all_items) == 5
            by_sym = {it["symbol"]: it for it in all_items}
            for item in all_items:
                assert item["source"] == "FuelTrack Price"
                assert item["symbol"].startswith("FT-")
                assert "EIA" not in item["symbol"] and "FRED" not in item["symbol"]
                assert "EIA" not in item["source"] and "FRED" not in item["source"]
                assert "EIA" not in item["name"] and "FRED" not in item["name"]

            # Real daily FuelTrack variations computed from internal anchors
            assert by_sym["FT-CRU-WTI-CUSH"]["change_pct"] == 1.57
            assert by_sym["FT-NG-HH-LA"]["change_pct"] == 10.44
            assert by_sym["FT-GAS-RBOB-87-NYH"]["change_pct"] is not None
            assert by_sym["FT-GAS-RBOB-87-NYH"]["change_pct"] < 0
            assert "DCOILWTICO" not in by_sym and "DHHNGSP" not in by_sym

            # Distinct per-stream history (Natural Gas ~ $3.67, NOT WTI $87.77) and never leaks anchor name
            r_ng_hist = tc.get("/api/markets/ohlcv?symbol=FT-NG-HH-LA&timeframe=ALL")
            assert r_ng_hist.status_code == 200
            ng_data = r_ng_hist.json()
            assert ng_data["latest_price"] == 3.67
            assert "DHHNGSP" not in str(ng_data)
    finally:
        reset_fueltrack_client(None)
        reset_rate_limits()


def test_unit_conversion_prevents_gal_vs_bbl_variation_outliers() -> None:
    reset_rate_limits()

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/logistics/physical-orders/sovereign-156"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "ft_code": "FT-BIO-DEF-US",
                            "clean_name": "Commercial Bulk Diesel Exhaust Fluid (DEF ISO 22241)",
                            "fueltrack_price": 73.26,
                            "fueltrack_price_native": 1.7505,
                            "native_unit": "USD/gal",
                            "unit": "USD/bbl",
                        }
                    ]
                },
            )
        if path.endswith("/public/prices"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"ticker": "DCOILWTICO", "price": 87.77, "change_pct": 1.57, "unit": "USD/bbl"},
                    ]
                },
            )
        if path.endswith("/public/prices/history"):
            return httpx.Response(
                200,
                json={
                    "items": [
                        {"publication_date": "2026-12-01", "price_value": 86.41},
                        {"publication_date": "2026-12-02", "price_value": 87.77},
                    ]
                },
            )
        if path.endswith("/logistics/quote"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "quote_hash_sha256": "a" * 64,
                    "origin_refinery": {"name": "Primary Origin Hub: Cushing Hub, OK"},
                    "logistics": {
                        "transport_mode": "MARITIME",
                        "route_distance_miles": 412.5,
                        "transit_time_estimated": "2.4 días marítimos",
                        "regulatory_basis": "Indexado a tarifa EIA Diésel Vivo & DTN",
                    },
                    "cost_breakdown_per_barrel": {
                        "freight_tariff": 3.50,
                        "eia_fuel_surcharge": 0.25,
                        "terminal_handling_fee": 0.30,
                        "transit_shrinkage_loss": 0.10,
                        "total_regional_taxes_bbl": 0.80,
                    },
                },
            )
        if path.endswith("/incoterms/metadata"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "nodes_list": [
                        {"id": "HOUSTON_USGC", "name": "Houston Ship Channel (PADD 3)", "country": "United States", "region": "North America", "lat": 29.74, "lon": -95.28, "wharfage_usd_bbl": 0.25},
                        {"id": "ROTTERDAM_ARA", "name": "Port of Rotterdam", "country": "Netherlands", "region": "Europe", "lat": 51.92, "lon": 4.47, "wharfage_usd_bbl": 0.35},
                    ],
                },
            )
        if path.endswith("/logistics/product-origins"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "available_origins": [
                        {"id": "CUSHING_OK", "name": "Enterprise Cushing Tankage", "state": "Oklahoma", "facility_type": "FCA Pipeline Hub", "operator": "Enterprise Products", "fob_diff_usd_bbl": 0.0},
                        {"id": "HOUSTON_MEH", "name": "Magellan East Houston MEH", "state": "Texas", "facility_type": "FOB Marine Terminal", "operator": "Magellan / ONEOK", "fob_diff_usd_bbl": 1.15},
                    ],
                },
            )
        if path.endswith("/incoterms/quote"):
            return httpx.Response(
                200,
                json={
                    "status": "OK",
                    "quote": {
                        "quote_id": "QT-FT-001",
                        "timestamp": "2026-12-03T16:50:00Z",
                        "commodity_id": "FT-CRU-WTI-CUSH",
                        "commodity_name": "WTI Cushing",
                        "commodity_category": "Crude Oil",
                        "platts_code": "PCAAT00",
                        "platts_benchmark": 86.0,
                        "incoterm": "CIF",
                        "zone_id": "ROTTERDAM_ARA",
                        "zone_name": "Rotterdam, Netherlands",
                        "zone_country": "Netherlands",
                        "audit_sha256": "b" * 64,
                        "breakdown": {
                            "benchmark_base_usd_bbl": 87.03,
                            "origin_diff_usd_bbl": 1.15,
                            "pipeline_gathering_usd_bbl": 0.45,
                            "wharfage_handling_usd_bbl": 0.25,
                            "freight_transport_usd_bbl": 3.40,
                            "fuel_surcharge_usd_bbl": 0.22,
                            "destination_terminal_usd_bbl": 0.30,
                            "cargo_insurance_usd_bbl": 0.16,
                            "transit_shrinkage_usd_bbl": 0.17,
                            "final_delivered_total_inc_tax_bbl": 93.13,
                            "total_usd_bbl": 93.13,
                        },
                        "prices": {"usd_bbl": 93.13, "usd_mt": 682.64, "usd_gal": 2.2174, "usd_liter": 0.5858},
                        "destination_valuation": {
                            "origin": {"lat": 35.98, "lon": -96.76},
                            "destination": {"resolved_name": "Rotterdam, Netherlands", "country": "Netherlands", "lat": 51.92, "lon": 4.47},
                            "logistics": {"transport_mode": "ocean_tanker", "route_distance_miles": 4980.0, "transit_time_estimated": "14 días", "regulatory_basis": "Tarifa EIA & Platts Maritime"},
                        },
                    },
                },
            )
        if path.endswith("/incoterms/assay-datasheet"):
            return httpx.Response(
                200,
                json={
                    "status": "OK",
                    "datasheet": {
                        "commodity_id": "FT-CRU-WTI-CUSH",
                        "commodity_name": "WTI Cushing",
                        "batch_number": "BATCH-WTI-2026",
                        "refinery_or_terminal": "Cushing Hub",
                        "operating_company": "FuelTrack Terminal",
                        "laboratory": "FuelTrack Lab Services",
                        "sample_date": "2026-12-03",
                        "bulletin_title": "Assay Oficial",
                        "assay_sha256": "c" * 64,
                        "astm_standards": [{"property": "API Gravity", "method": "ASTM D4052", "specification": "38-42", "result": "39.6", "status": "CONFORME"}],
                        "distillation_cuts": [{"fraction": "Naphtha", "temp_range": "30-180°C", "yield_vol_pct": 28.5, "yield_wt_pct": 24.2}],
                    },
                },
            )
        if path.endswith("/incoterms/assay-pdf"):
            return httpx.Response(200, content=b"%PDF-1.4\n%Mock Official FuelTrack Assay PDF\n%%EOF", headers={"content-type": "application/pdf"})
        return httpx.Response(404, json={})

    client = _make_mock_client(handler)
    reset_fueltrack_client(client)
    try:
        app = create_app()
        with TestClient(app) as tc:
            snap = tc.get("/api/markets/overview?scope=all").json()
            item = next(x for x in snap["items"] if x["symbol"] == "FT-BIO-DEF-US")
            assert item["unit"] == "USD/gal"
            assert item["change_pct"] is not None
            assert 1.0 < item["change_pct"] < 3.0

            ohlcv = tc.get("/api/markets/ohlcv?symbol=FT-BIO-DEF-US&timeframe=1M").json()
            assert ohlcv["latest_price"] == 1.7505
            assert ohlcv["points"][0]["close"] > 1.5
            assert ohlcv["points"][0]["close"] < 2.0
    finally:
        reset_fueltrack_client(None)
        reset_rate_limits()


def test_ohlcv_aligns_exactly_with_snapshot_when_history_lags() -> None:
    reset_rate_limits()

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/logistics/physical-orders/sovereign-156"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "ft_code": "FT-CRU-BRENT-NS",
                            "clean_name": "Dated North Sea Light Sweet - Sullom Voe",
                            "fueltrack_price_native": 93.35,
                            "native_unit": "USD/bbl",
                        }
                    ]
                },
            )
        if path.endswith("/public/prices"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"ticker": "DCOILBRENTEU", "price": 93.35, "change_pct": -1.52, "unit": "USD/bbl"},
                    ]
                },
            )
        if path.endswith("/public/prices/history"):
            return httpx.Response(
                200,
                json={
                    "items": [
                        {"publication_date": "2026-11-30", "price_value": 104.20},
                        {"publication_date": "2026-12-01", "price_value": 96.50},
                        {"publication_date": "2026-12-02", "price_value": 95.71},
                    ]
                },
            )
        if path.endswith("/logistics/quote"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "quote_hash_sha256": "a" * 64,
                    "origin_refinery": {"name": "Primary Origin Hub: Cushing Hub, OK"},
                    "logistics": {
                        "transport_mode": "MARITIME",
                        "route_distance_miles": 412.5,
                        "transit_time_estimated": "2.4 días marítimos",
                        "regulatory_basis": "Indexado a tarifa EIA Diésel Vivo & DTN",
                    },
                    "cost_breakdown_per_barrel": {
                        "freight_tariff": 3.50,
                        "eia_fuel_surcharge": 0.25,
                        "terminal_handling_fee": 0.30,
                        "transit_shrinkage_loss": 0.10,
                        "total_regional_taxes_bbl": 0.80,
                    },
                },
            )
        if path.endswith("/incoterms/metadata"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "nodes_list": [
                        {"id": "HOUSTON_USGC", "name": "Houston Ship Channel (PADD 3)", "country": "United States", "region": "North America", "lat": 29.74, "lon": -95.28, "wharfage_usd_bbl": 0.25},
                        {"id": "ROTTERDAM_ARA", "name": "Port of Rotterdam", "country": "Netherlands", "region": "Europe", "lat": 51.92, "lon": 4.47, "wharfage_usd_bbl": 0.35},
                    ],
                },
            )
        if path.endswith("/logistics/product-origins"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "available_origins": [
                        {"id": "CUSHING_OK", "name": "Enterprise Cushing Tankage", "state": "Oklahoma", "facility_type": "FCA Pipeline Hub", "operator": "Enterprise Products", "fob_diff_usd_bbl": 0.0},
                        {"id": "HOUSTON_MEH", "name": "Magellan East Houston MEH", "state": "Texas", "facility_type": "FOB Marine Terminal", "operator": "Magellan / ONEOK", "fob_diff_usd_bbl": 1.15},
                    ],
                },
            )
        if path.endswith("/incoterms/quote"):
            return httpx.Response(
                200,
                json={
                    "status": "OK",
                    "quote": {
                        "quote_id": "QT-FT-001",
                        "timestamp": "2026-12-03T16:50:00Z",
                        "commodity_id": "FT-CRU-WTI-CUSH",
                        "commodity_name": "WTI Cushing",
                        "commodity_category": "Crude Oil",
                        "platts_code": "PCAAT00",
                        "platts_benchmark": 86.0,
                        "incoterm": "CIF",
                        "zone_id": "ROTTERDAM_ARA",
                        "zone_name": "Rotterdam, Netherlands",
                        "zone_country": "Netherlands",
                        "audit_sha256": "b" * 64,
                        "breakdown": {
                            "benchmark_base_usd_bbl": 87.03,
                            "origin_diff_usd_bbl": 1.15,
                            "pipeline_gathering_usd_bbl": 0.45,
                            "wharfage_handling_usd_bbl": 0.25,
                            "freight_transport_usd_bbl": 3.40,
                            "fuel_surcharge_usd_bbl": 0.22,
                            "destination_terminal_usd_bbl": 0.30,
                            "cargo_insurance_usd_bbl": 0.16,
                            "transit_shrinkage_usd_bbl": 0.17,
                            "final_delivered_total_inc_tax_bbl": 93.13,
                            "total_usd_bbl": 93.13,
                        },
                        "prices": {"usd_bbl": 93.13, "usd_mt": 682.64, "usd_gal": 2.2174, "usd_liter": 0.5858},
                        "destination_valuation": {
                            "origin": {"lat": 35.98, "lon": -96.76},
                            "destination": {"resolved_name": "Rotterdam, Netherlands", "country": "Netherlands", "lat": 51.92, "lon": 4.47},
                            "logistics": {"transport_mode": "ocean_tanker", "route_distance_miles": 4980.0, "transit_time_estimated": "14 días", "regulatory_basis": "Tarifa EIA & Platts Maritime"},
                        },
                    },
                },
            )
        if path.endswith("/incoterms/assay-datasheet"):
            return httpx.Response(
                200,
                json={
                    "status": "OK",
                    "datasheet": {
                        "commodity_id": "FT-CRU-WTI-CUSH",
                        "commodity_name": "WTI Cushing",
                        "batch_number": "BATCH-WTI-2026",
                        "refinery_or_terminal": "Cushing Hub",
                        "operating_company": "FuelTrack Terminal",
                        "laboratory": "FuelTrack Lab Services",
                        "sample_date": "2026-12-03",
                        "bulletin_title": "Assay Oficial",
                        "assay_sha256": "c" * 64,
                        "astm_standards": [{"property": "API Gravity", "method": "ASTM D4052", "specification": "38-42", "result": "39.6", "status": "CONFORME"}],
                        "distillation_cuts": [{"fraction": "Naphtha", "temp_range": "30-180°C", "yield_vol_pct": 28.5, "yield_wt_pct": 24.2}],
                    },
                },
            )
        if path.endswith("/incoterms/assay-pdf"):
            return httpx.Response(200, content=b"%PDF-1.4\n%Mock Official FuelTrack Assay PDF\n%%EOF", headers={"content-type": "application/pdf"})
        return httpx.Response(404, json={})

    client = _make_mock_client(handler)
    reset_fueltrack_client(client)
    try:
        app = create_app()
        with TestClient(app) as tc:
            snap = tc.get("/api/markets/overview?scope=physical").json()
            brent = next(x for x in snap["items"] if x["symbol"] == "FT-CRU-BRENT-NS")
            assert brent["price"] == 93.35
            assert brent["change_pct"] == -1.52
            assert brent["direction"] == "down"

            ohlcv = tc.get("/api/markets/ohlcv?symbol=FT-CRU-BRENT-NS&timeframe=1M").json()
            assert ohlcv["latest_price"] == 93.35
            assert ohlcv["points"][-1]["close"] == 93.35
    finally:
        reset_fueltrack_client(None)
        reset_rate_limits()


def test_real_historical_candles_unified_200_and_quoting_engine() -> None:
    reset_rate_limits()

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/logistics/physical-orders/sovereign-156"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "ft_code": "FT-CRU-WTI-CUSH",
                            "clean_name": "West Texas Intermediate Crude - Cushing Hub",
                            "fueltrack_price_native": 87.03,
                            "native_unit": "USD/bbl",
                        },
                        {
                            "ft_code": "FT-CRU-BRENT-NS",
                            "clean_name": "Dated North Sea Light Sweet - Sullom Voe",
                            "fueltrack_price_native": 91.50,
                            "native_unit": "USD/bbl",
                        },
                        {
                            "ft_code": "FT-GAS-RBOB-87-NYH",
                            "clean_name": "Reformulated Gasoline RBOB 87 - NYH",
                            "fueltrack_price_native": 2.45,
                            "native_unit": "USD/gal",
                        },
                    ]
                },
            )
        if path.endswith("/public/commodities"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"ticker": "GC=F", "name": "Oro Comex (CME)", "category": "Metals", "price": 3790.0, "change_pct": 1.12, "unit": "USD"},
                        {"ticker": "VIRT-SPREAD-BRENT-WTI", "name": "Arbitraje Brent - WTI", "category": "Crude", "price": 4.47, "change_pct": -0.35, "unit": "USD"},
                        {"ticker": "AAL", "name": "Corporate Equity Excluded", "category": "Industrials", "price": 12.50, "unit": "USD"},
                    ]
                },
            )
        if path.endswith("/public/prices"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"ticker": "DCOILWTICO", "price": 87.03, "change_pct": 1.15, "unit": "USD/bbl"},
                        {"ticker": "DCOILBRENTEU", "price": 91.50, "change_pct": -0.80, "unit": "USD/bbl"},
                        {"ticker": "GASREGNYH", "price": 2.45, "change_pct": -0.45, "unit": "USD/gal"},
                    ]
                },
            )
        if path.endswith("/public/prices/history"):
            tk = request.url.params.get("ticker")
            if tk == "DCOILBRENTEU":
                return httpx.Response(
                    200,
                    json={
                        "items": [
                            {"publication_date": "2026-12-01", "price_value": 94.10, "price_low": 93.40, "price_high": 94.80},
                            {"publication_date": "2026-12-02", "price_value": 92.20, "price_low": 91.50, "price_high": 93.10},
                            {"publication_date": "2026-12-03", "price_value": 91.50, "price_low": 90.80, "price_high": 92.40},
                        ]
                    },
                )
            if tk == "GC=F":
                return httpx.Response(
                    200,
                    json={
                        "items": [
                            {"publication_date": "2026-12-01", "price_value": 3627.7, "price_low": 3610.0, "price_high": 3704.0},
                            {"publication_date": "2026-12-02", "price_value": 3679.5, "price_low": 3594.8, "price_high": 3706.0},
                            {"publication_date": "2026-12-03", "price_value": 3790.0, "price_low": 3662.9, "price_high": 3803.4},
                        ]
                    },
                )
            return httpx.Response(
                200,
                json={
                    "items": [
                        {"publication_date": "2026-12-01", "price_value": 85.90, "price_low": 85.10, "price_high": 86.20},
                        {"publication_date": "2026-12-02", "price_value": 86.40, "price_low": 85.80, "price_high": 86.90},
                        {"publication_date": "2026-12-03", "price_value": 87.03, "price_low": 86.25, "price_high": 87.40},
                    ]
                },
            )
        if path.endswith("/logistics/quote"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "quote_hash_sha256": "a" * 64,
                    "origin_refinery": {"name": "Primary Origin Hub: Cushing Hub, OK"},
                    "logistics": {
                        "transport_mode": "MARITIME",
                        "route_distance_miles": 412.5,
                        "transit_time_estimated": "2.4 días marítimos",
                        "regulatory_basis": "Indexado a tarifa EIA Diésel Vivo & DTN",
                    },
                    "cost_breakdown_per_barrel": {
                        "freight_tariff": 3.50,
                        "eia_fuel_surcharge": 0.25,
                        "terminal_handling_fee": 0.30,
                        "transit_shrinkage_loss": 0.10,
                        "total_regional_taxes_bbl": 0.80,
                    },
                },
            )
        if path.endswith("/incoterms/metadata"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "nodes_list": [
                        {"id": "HOUSTON_USGC", "name": "Houston Ship Channel (PADD 3)", "country": "United States", "region": "North America", "lat": 29.74, "lon": -95.28, "wharfage_usd_bbl": 0.25},
                        {"id": "ROTTERDAM_ARA", "name": "Port of Rotterdam", "country": "Netherlands", "region": "Europe", "lat": 51.92, "lon": 4.47, "wharfage_usd_bbl": 0.35},
                    ],
                },
            )
        if path.endswith("/logistics/product-origins"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "available_origins": [
                        {"id": "CUSHING_OK", "name": "Enterprise Cushing Tankage", "state": "Oklahoma", "facility_type": "FCA Pipeline Hub", "operator": "Enterprise Products", "fob_diff_usd_bbl": 0.0},
                        {"id": "HOUSTON_MEH", "name": "Magellan East Houston MEH", "state": "Texas", "facility_type": "FOB Marine Terminal", "operator": "Magellan / ONEOK", "fob_diff_usd_bbl": 1.15},
                    ],
                },
            )
        if path.endswith("/incoterms/quote"):
            return httpx.Response(
                200,
                json={
                    "status": "OK",
                    "quote": {
                        "quote_id": "QT-FT-001",
                        "timestamp": "2026-12-03T16:50:00Z",
                        "commodity_id": "FT-CRU-WTI-CUSH",
                        "commodity_name": "WTI Cushing",
                        "commodity_category": "Crude Oil",
                        "platts_code": "PCAAT00",
                        "platts_benchmark": 86.0,
                        "incoterm": "CIF",
                        "zone_id": "ROTTERDAM_ARA",
                        "zone_name": "Rotterdam, Netherlands",
                        "zone_country": "Netherlands",
                        "audit_sha256": "b" * 64,
                        "breakdown": {
                            "benchmark_base_usd_bbl": 87.03,
                            "origin_diff_usd_bbl": 1.15,
                            "pipeline_gathering_usd_bbl": 0.45,
                            "wharfage_handling_usd_bbl": 0.25,
                            "freight_transport_usd_bbl": 3.40,
                            "fuel_surcharge_usd_bbl": 0.22,
                            "destination_terminal_usd_bbl": 0.30,
                            "cargo_insurance_usd_bbl": 0.16,
                            "transit_shrinkage_usd_bbl": 0.17,
                            "final_delivered_total_inc_tax_bbl": 93.13,
                            "total_usd_bbl": 93.13,
                        },
                        "prices": {"usd_bbl": 93.13, "usd_mt": 682.64, "usd_gal": 2.2174, "usd_liter": 0.5858},
                        "destination_valuation": {
                            "origin": {"lat": 35.98, "lon": -96.76},
                            "destination": {"resolved_name": "Rotterdam, Netherlands", "country": "Netherlands", "lat": 51.92, "lon": 4.47},
                            "logistics": {"transport_mode": "ocean_tanker", "route_distance_miles": 4980.0, "transit_time_estimated": "14 días", "regulatory_basis": "Tarifa EIA & Platts Maritime"},
                        },
                    },
                },
            )
        if path.endswith("/incoterms/assay-datasheet"):
            return httpx.Response(
                200,
                json={
                    "status": "OK",
                    "datasheet": {
                        "commodity_id": "FT-CRU-WTI-CUSH",
                        "commodity_name": "WTI Cushing",
                        "batch_number": "BATCH-WTI-2026",
                        "refinery_or_terminal": "Cushing Hub",
                        "operating_company": "FuelTrack Terminal",
                        "laboratory": "FuelTrack Lab Services",
                        "sample_date": "2026-12-03",
                        "bulletin_title": "Assay Oficial",
                        "assay_sha256": "c" * 64,
                        "astm_standards": [{"property": "API Gravity", "method": "ASTM D4052", "specification": "38-42", "result": "39.6", "status": "CONFORME"}],
                        "distillation_cuts": [{"fraction": "Naphtha", "temp_range": "30-180°C", "yield_vol_pct": 28.5, "yield_wt_pct": 24.2}],
                    },
                },
            )
        if path.endswith("/incoterms/assay-pdf"):
            return httpx.Response(200, content=b"%PDF-1.4\n%Mock Official FuelTrack Assay PDF\n%%EOF", headers={"content-type": "application/pdf"})
        return httpx.Response(404, json={})

    client = _make_mock_client(handler)
    reset_fueltrack_client(client)
    try:
        app = create_app()
        with TestClient(app) as tc:
            # 1. Unified digital commodities merge into scope=all while physical stays strictly Oil & Gas (WTI & Brent)
            ov_phys = tc.get("/api/markets/overview?scope=physical").json()
            assert {x["symbol"] for x in ov_phys["items"]} == {"FT-CRU-WTI-CUSH", "FT-CRU-BRENT-NS"}

            ov_all = tc.get("/api/markets/overview?scope=all").json()
            syms_all = {x["symbol"] for x in ov_all["items"]}
            assert {"FT-CRU-WTI-CUSH", "FT-CRU-BRENT-NS", "FT-GAS-RBOB-87-NYH", "GC=F", "VIRT-SPREAD-BRENT-WTI"} == syms_all
            assert "AAL" not in syms_all
            gold = next(x for x in ov_all["items"] if x["symbol"] == "GC=F")
            assert gold["name"] == "Oro Comex"
            assert gold["is_physical_eligible"] is False

            # 2. Distinct real historical series per commodity with reconstructed candle open = prev_close
            c_wti = tc.get("/api/markets/ohlcv?symbol=FT-CRU-WTI-CUSH&timeframe=1M").json()
            c_br = tc.get("/api/markets/ohlcv?symbol=FT-CRU-BRENT-NS&timeframe=1M").json()
            c_gold = tc.get("/api/markets/ohlcv?symbol=GC=F&timeframe=1M").json()
            assert c_wti["latest_price"] == 87.03
            assert c_br["latest_price"] == 91.50
            assert c_wti["change_pct"] > 0 and c_br["change_pct"] < 0
            assert c_br["points"][1]["open"] == 94.10
            assert c_gold["latest_price"] == 3790.0
            assert c_gold["points"][1]["open"] == 3627.7

            # 3. Physical quote succeeds on WTI buy (Ask price)
            q_phys = tc.post(
                "/api/quotes/preview",
                json={"symbol": "FT-CRU-WTI-CUSH", "market_mode": "physical", "side": "buy", "quantity": 1000, "incoterm": "FOB"},
            )
            assert q_phys.status_code == 200
            qp = q_phys.json()
            assert qp["executed_unit_price"] == round(87.03 * 1.0012, 4)
            assert qp["incoterm"] == "FOB"
            assert len(qp["integrity_hash"]) == 64

            # 4. Physical quote blocks refined gasoline & Metals, while Digital allows them
            q_blocked = tc.post(
                "/api/quotes/preview",
                json={"symbol": "FT-GAS-RBOB-87-NYH", "market_mode": "physical", "side": "sell", "quantity": 500},
            )
            assert q_blocked.status_code == 400

            q_digital = tc.post(
                "/api/quotes/preview",
                json={"symbol": "FT-GAS-RBOB-87-NYH", "market_mode": "digital", "side": "sell", "quantity": 500},
            )
            assert q_digital.status_code == 200
            assert q_digital.json()["incoterm"] is None
            assert q_digital.json()["market_mode"] == "digital"

            # 5. Sparkline matches get_ohlcv('1M') closes 1:1
            wti_item = next(x for x in ov_phys["items"] if x["symbol"] == "FT-CRU-WTI-CUSH")
            wti_1m_closes = [round(p["close"], 4) for p in c_wti["points"]]
            assert wti_item["sparkline"] == wti_1m_closes

            # 6. Physical shipping destinations + average-price estimator
            dest_resp = tc.get("/api/quotes/shipping-destinations")
            assert dest_resp.status_code == 200
            dest_keys = {d["key"] for d in dest_resp.json()}
            assert {"HOUSTON_TX", "ROTTERDAM_NL"}.issubset(dest_keys)

            ship_cif = tc.post(
                "/api/quotes/shipping-estimate",
                json={
                    "symbol": "FT-CRU-WTI-CUSH",
                    "quantity": 1000,
                    "incoterm": "CIF",
                    "transport_mode": "MARITIME",
                    "destination_key": "HOUSTON_TX",
                },
            )
            assert ship_cif.status_code == 200
            sc = ship_cif.json()
            assert sc["is_average_estimate"] is True
            assert "promedio" in sc["disclaimer"].lower()
            assert len(sc["integrity_hash"]) == 64
            assert sc["freight_unit_cost"] == 3.5
            assert sc["average_estimated_unit_price"] > sc["base_commodity_unit_price"]
            assert "EIA" not in sc["regulatory_basis"] and "DTN" not in sc["regulatory_basis"]

            # Physical shipping estimate rejects Digital-only symbols (e.g., Gold Futures)
            ship_blocked = tc.post(
                "/api/quotes/shipping-estimate",
                json={
                    "symbol": "GC=F",
                    "quantity": 100,
                    "incoterm": "CIF",
                    "transport_mode": "AUTO",
                    "destination_key": "HOUSTON_TX",
                },
            )
            assert ship_blocked.status_code == 400

            # 7. Full Incoterms 2020 metadata, origins, scrubbed calculation & ASTM assay
            meta_r = tc.get("/api/quotes/incoterms/metadata")
            assert meta_r.status_code == 200
            assert meta_r.json()["total"] == 2

            orig_r = tc.get("/api/quotes/incoterms/origins?symbol=FT-CRU-WTI-CUSH")
            assert orig_r.status_code == 200
            orig_list = orig_r.json()["available_origins"]
            assert len(orig_list) >= 2
            assert all("supported_incoterms" in o for o in orig_list)

            calc_r = tc.post(
                "/api/quotes/incoterms/calculate",
                json={
                    "symbol": "FT-CRU-WTI-CUSH",
                    "zone_id": "ROTTERDAM_ARA",
                    "destination": "Rotterdam, Netherlands",
                    "incoterm": "CIF",
                    "transport_mode": "ocean_tanker",
                    "lot_tier": "marine_cargo",
                    "quantity": 1000,
                },
            )
            assert calc_r.status_code == 200
            calc_j = calc_r.json()
            assert calc_j["is_average_estimate"] is True
            assert calc_j["average_estimated_unit_bbl"] == 93.13
            assert calc_j["average_estimated_total_usd"] == 93130.0
            assert "platts_code" not in calc_j["quote"]
            assert "platts_benchmark" not in calc_j["quote"]
            reg_basis = calc_j["quote"]["destination_valuation"]["logistics"]["regulatory_basis"]
            assert "EIA" not in reg_basis and "Platts" not in reg_basis

            assay_r = tc.get("/api/quotes/incoterms/assay?symbol=FT-CRU-WTI-CUSH")
            assert assay_r.status_code == 200
            ds = assay_r.json()["datasheet"]
            assert ds["is_referential"] is True
            assert ds["batch_number"].startswith("REF-FT-CRU-WTI-CUSH-")
            assert "Cushing" in ds["refinery_or_terminal"]
            assert ds["report_title"].startswith("REPORTE REFERENCIAL DE ")

            pdf_r = tc.get("/api/quotes/incoterms/assay-pdf?symbol=FT-CRU-WTI-CUSH")
            assert pdf_r.status_code == 200
            assert pdf_r.headers.get("content-type") == "application/pdf"
            assert pdf_r.content.startswith(b"%PDF")
    finally:
        reset_fueltrack_client(None)
        reset_rate_limits()


def test_referential_reports_across_crude_gas_and_ngl() -> None:
    """Verify Crude, Natural Gas, and NGL reports use real origin hubs, live specs, and zero fake certifications."""
    import io
    from pypdf import PdfReader

    reset_rate_limits()

    def _pdf_text(pdf_bytes: bytes) -> str:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        raw = "\n".join((page.extract_text() or "") for page in reader.pages)
        return " ".join(raw.split())

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/public/prices"):
            return httpx.Response(200, json={"data": []})
        if path.endswith("/logistics/physical-orders/sovereign-156"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "ft_code": "FT-CRU-WTI-CUSH",
                            "name": "West Texas Intermediate Crude — Cushing Hub",
                            "price": 85.75,
                            "category": "Crude Oil",
                            "api": 39.6,
                            "sulfur_pct": 0.24,
                            "basin_hub": "Cushing Hub, Oklahoma",
                            "country": "United States",
                            "unit": "USD/bbl",
                            "source_timestamp": "2026-12-03T18:30:00+00:00",
                        },
                        {
                            "ft_code": "FT-NG-HH-LA",
                            "name": "Pipeline Dry Natural Gas — Henry Hub",
                            "price": 3.513,
                            "category": "Natural Gas & NGLs",
                            "api": None,
                            "sulfur_pct": 0.0005,
                            "basin_hub": "Sabine Pipe Line Henry Hub, Erath, LA",
                            "country": "United States",
                            "unit": "USD/MMBtu",
                            "source_timestamp": "2026-12-03T18:30:00+00:00",
                        },
                        {
                            "ft_code": "FT-NGL-PROP-MB",
                            "name": "Commercial Purity Propane HD-5 — Mont Belvieu",
                            "price": 0.992,
                            "category": "Natural Gas & NGLs",
                            "api": 92.0,
                            "sulfur_pct": 0.0005,
                            "basin_hub": "Mont Belvieu Caverns & Fractionators, TX",
                            "country": "United States",
                            "unit": "USD/gal",
                            "source_timestamp": "2026-12-03T18:30:00+00:00",
                        },
                    ]
                },
            )
        if path.endswith("/logistics/product-origins"):
            prod = request.url.params.get("product_id", "")
            if prod == "FT-CRU-WTI-CUSH":
                return httpx.Response(
                    200,
                    json={
                        "available_origins": [
                            {
                                "id": "CUSHING_OK",
                                "name": "Cushing NYMEX Hub Storage & Terminal (Oklahoma)",
                                "state": "Oklahoma",
                                "country": "USA",
                                "facility_type": "Pipeline Hub (FCA)",
                                "operator": "Enbridge, Enterprise Products, Plains All American",
                            },
                            {
                                "id": "HOUSTON_MEH",
                                "name": "Magellan East Houston Terminal (MEH)",
                                "state": "Texas",
                                "country": "USA",
                                "facility_type": "FOB Marine Terminal",
                                "operator": "ONEOK / Magellan Midstream",
                            },
                        ]
                    },
                )
            return httpx.Response(200, json={"available_origins": []})
        return httpx.Response(404, json={})

    forbidden_phrases = (
        "CERTIFICADO OFICIAL",
        "OPERADOR CERTIFICADO",
        "OPERADOR DE REFINER",
        "DECLARACI",
        "AUTENTICADO",
        "CONFORME EN PLANTA",
        "JEFE DE LABORATORIO",
        "INSPECTOR AUTORIZADO",
        "OFFICIAL CERTIFICATE",
        "CERTIFIED OPERATOR",
        "SWORN DECLARATION",
        "Platts",
        "S&P Global",
        "Argus",
        "Bloomberg",
    )

    client = _make_mock_client(handler)
    reset_fueltrack_client(client)
    try:
        app = create_app()
        with TestClient(app) as tc:
            # 1. Natural Gas must NEVER show °API, 40.0°, Naphtha, or Crude distillation cuts
            ng_json = tc.get("/api/quotes/incoterms/assay?symbol=FT-NG-HH-LA").json()["datasheet"]
            assert ng_json["commodity_class"] == "NATURAL_GAS"
            assert ng_json["is_referential"] is True
            assert "SABINE PIPE LINE HENRY HUB, ERATH, LA" in ng_json["report_title"]
            assert ng_json["distillation_cuts"] == []
            assert "api_gravity" not in ng_json["properties"]
            assert any("Metano" in row["col1"] for row in ng_json["profile_rows"])

            ng_pdf_r = tc.get("/api/quotes/incoterms/assay-pdf?symbol=FT-NG-HH-LA")
            assert ng_pdf_r.status_code == 200
            ng_txt = _pdf_text(ng_pdf_r.content)
            assert "REPORTE REFERENCIAL DE SABINE PIPE LINE HENRY HUB" in ng_txt
            assert "SIN VALOR DE CERTIFICADO DE LABORATORIO" in ng_txt
            assert "1,028 BTU/scf" in ng_txt
            assert "°API" not in ng_txt
            assert "40.0" not in ng_txt
            assert "Nafta" not in ng_txt
            assert "Q&Q;" not in ng_txt
            for bad in forbidden_phrases:
                assert bad.lower() not in ng_txt.lower(), f"Forbidden phrase '{bad}' found in Natural Gas PDF"

            # 2. Propane HD-5 NGL must show GPA 2140 Specific Gravity & Propane purity, NOT 92.0°/40.0° API or crude cuts
            ngl_json = tc.get("/api/quotes/incoterms/assay?symbol=FT-NGL-PROP-MB").json()["datasheet"]
            assert ngl_json["commodity_class"] == "NGL"
            assert "MONT BELVIEU CAVERNS & FRACTIONATORS, TX" in ngl_json["report_title"]
            assert ngl_json["distillation_cuts"] == []
            ngl_pdf_txt = _pdf_text(tc.get("/api/quotes/incoterms/assay-pdf?symbol=FT-NGL-PROP-MB").content)
            assert "REPORTE REFERENCIAL DE MONT BELVIEU" in ngl_pdf_txt
            assert "0.508" in ngl_pdf_txt
            assert "92.0° API" not in ngl_pdf_txt and "40.0° API" not in ngl_pdf_txt

            # 3. Crude Oil WTI with explicit origin_id must update report title to that exact terminal
            wti_meh = tc.get("/api/quotes/incoterms/assay?symbol=FT-CRU-WTI-CUSH&origin_id=HOUSTON_MEH").json()["datasheet"]
            assert wti_meh["commodity_class"] == "CRUDE_OIL"
            assert "MAGELLAN EAST HOUSTON TERMINAL (MEH)" in wti_meh["report_title"]
            assert wti_meh["operating_company"] == "ONEOK / Magellan Midstream"
            assert wti_meh["properties"]["api_gravity"] == 39.6
            wti_pdf_txt = _pdf_text(tc.get("/api/quotes/incoterms/assay-pdf?symbol=FT-CRU-WTI-CUSH&origin_id=HOUSTON_MEH").content)
            assert "REPORTE REFERENCIAL DE MAGELLAN EAST HOUSTON TERMINAL" in wti_pdf_txt
            assert "39.6° API" in wti_pdf_txt

            # 4. English (lang=en) must translate all headers, specs, KPIs, and filename cleanly
            ng_en = tc.get("/api/quotes/incoterms/assay?symbol=FT-NG-HH-LA&lang=en").json()["datasheet"]
            assert ng_en["language"] == "en"
            assert ng_en["document_type"] == "REFERENTIAL TECHNICAL REPORT"
            assert ng_en["report_title"].startswith("REFERENTIAL REPORT — SABINE PIPE LINE HENRY HUB")
            assert any("Methane (CH4)" in row["col1"] for row in ng_en["profile_rows"])
            assert ng_en["astm_standards"][0]["status"] == "REFERENTIAL"

            ng_en_pdf_r = tc.get("/api/quotes/incoterms/assay-pdf?symbol=FT-NG-HH-LA&lang=en&download=true")
            assert ng_en_pdf_r.status_code == 200
            assert "Referential_Report_FT-NG-HH-LA_EN.pdf" in ng_en_pdf_r.headers.get("content-disposition", "")
            ng_en_txt = _pdf_text(ng_en_pdf_r.content)
            assert "REFERENTIAL REPORT — SABINE PIPE LINE HENRY HUB" in ng_en_txt or "REFERENTIAL REPORT - SABINE PIPE LINE HENRY HUB" in ng_en_txt
            assert "NO VALUE AS A LABORATORY CERTIFICATE" in ng_en_txt
            assert "Methane (CH4)" in ng_en_txt
            assert "°API" not in ng_en_txt
            assert "Q&Q;" not in ng_en_txt
            for bad in forbidden_phrases:
                assert bad.lower() not in ng_en_txt.lower(), f"Forbidden phrase '{bad}' found in EN Gas PDF"

            wti_en_pdf_txt = _pdf_text(
                tc.get("/api/quotes/incoterms/assay-pdf?symbol=FT-CRU-WTI-CUSH&origin_id=HOUSTON_MEH&lang=en").content
            )
            assert "Light Sweet Crude" in wti_en_pdf_txt
            assert "REFERENTIAL PHYSICOCHEMICAL PARAMETERS" in wti_en_pdf_txt
            assert "39.6° API" in wti_en_pdf_txt
            assert "SHA-256" not in wti_en_pdf_txt
            assert "SHA-256" not in ng_txt
            assert "SHA-256" not in ng_en_txt
            assert "2026-12-03 18:30 UTC" in wti_en_pdf_txt
    finally:
        reset_fueltrack_client(None)
        reset_rate_limits()


def test_origin_normalizer_incoterm_filters_and_geography() -> None:
    """Verify geographic cleanup (no Sicily on WTI, no Texas on Brent) and strict ?incoterm= filtering."""
    reset_rate_limits()

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/public/prices"):
            return httpx.Response(200, json={"data": []})
        if path.endswith("/logistics/physical-orders/sovereign-156"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "ft_code": "FT-CRU-WTI-CUSH",
                            "name": "West Texas Intermediate Crude — Cushing Hub",
                            "price": 81.83,
                            "category": "Crude Oil",
                            "api": 39.6,
                            "sulfur_pct": 0.24,
                            "basin_hub": "Cushing Hub, Oklahoma",
                            "country": "United States",
                            "unit": "USD/bbl",
                        },
                        {
                            "ft_code": "FT-CRU-BRENT-NS",
                            "name": "Dated North Sea Light Sweet — Sullom Voe",
                            "price": 87.57,
                            "category": "Crude Oil",
                            "api": 38.3,
                            "sulfur_pct": 0.37,
                            "basin_hub": "North Sea / Sullom Voe Maritime Hub",
                            "country": "United Kingdom",
                            "unit": "USD/bbl",
                        },
                    ]
                },
            )
        if path.endswith("/logistics/product-origins"):
            prod = request.url.params.get("product_id", "")
            if prod == "FT-CRU-WTI-CUSH":
                # Simulate actual upstream bug: misattributed Louisiana state + leaked European ports
                return httpx.Response(
                    200,
                    json={
                        "available_origins": [
                            {"id": "PRODUCT_ORIGIN", "name": "Primary Origin Hub: Cushing Hub, Oklahoma", "state": "Louisiana", "facility_type": "Primary Hub (FOB)"},
                            {"id": "SHELL_PERNIS_ROTTERDAM", "name": "Port of Rotterdam (ARA)", "state": "Holanda Meridional", "facility_type": "Marine Port (FOB)"},
                            {"id": "PORT_AUGUSTA_MED", "name": "Port of Augusta (Italy)", "state": "Sicilia", "facility_type": "Marine Port (FOB)"},
                        ]
                    },
                )
            if prod == "FT-CRU-BRENT-NS":
                # Simulate upstream bug: North Sea labeled as Texas
                return httpx.Response(
                    200,
                    json={
                        "available_origins": [
                            {"id": "PRODUCT_ORIGIN", "name": "Primary Origin Hub: North Sea / Sullom Voe Maritime Hub", "state": "Texas", "facility_type": "Primary Hub (FOB)"},
                            {"id": "PORT_NORTH_SEA_SULLOM", "name": "North Sea Terminals", "state": "Scotland / Vestland", "facility_type": "Offshore Wellheads & Marine Terminal (EXW/FOB)", "modes": ["ocean_tanker", "pipeline"]},
                        ]
                    },
                )
            return httpx.Response(200, json={"available_origins": []})
        return httpx.Response(404, json={})

    client = _make_mock_client(handler)
    reset_fueltrack_client(client)
    try:
        app = create_app()
        with TestClient(app) as tc:
            # 1. WTI all normalized origins: NO Sicilia/Rotterdam, PRODUCT_ORIGIN fixed to Oklahoma
            wti_all = tc.get("/api/quotes/incoterms/origins?symbol=FT-CRU-WTI-CUSH").json()
            ids_all = {o["id"] for o in wti_all["available_origins"]}
            states_all = {o["state"] for o in wti_all["available_origins"]}
            assert "SHELL_PERNIS_ROTTERDAM" not in ids_all
            assert "PORT_AUGUSTA_MED" not in ids_all
            assert "Sicilia" not in states_all
            prim = next(o for o in wti_all["available_origins"] if o["id"] == "PRODUCT_ORIGIN")
            assert prim["state"] == "Oklahoma"

            # 2. Strict EXW filter on WTI: ONLY Wellheads (Texas Permian & Eagle Ford), NO Cushing FCA hub & NO Houston FOB dock
            wti_exw = tc.get("/api/quotes/incoterms/origins?symbol=FT-CRU-WTI-CUSH&incoterm=EXW").json()
            exw_ids = {o["id"] for o in wti_exw["available_origins"]}
            assert "WELL_PERMIAN_MIDLAND" in exw_ids
            assert "WELL_EAGLE_FORD_STX" in exw_ids
            assert "HUB_CUSHING_OK" not in exw_ids
            assert "PORT_HOUSTON_MEH" not in exw_ids

            # 3. Strict FOB filter on WTI: ONLY marine export berths/ports, NO Permian wellhead & NO Cushing hub
            wti_fob = tc.get("/api/quotes/incoterms/origins?symbol=FT-CRU-WTI-CUSH&incoterm=FOB").json()
            fob_ids = {o["id"] for o in wti_fob["available_origins"]}
            assert "PORT_HOUSTON_MEH" in fob_ids
            assert "WELL_PERMIAN_MIDLAND" not in fob_ids
            assert "HUB_CUSHING_OK" not in fob_ids

            # 4. Brent North Sea: zero Texas leak
            brent = tc.get("/api/quotes/incoterms/origins?symbol=FT-CRU-BRENT-NS").json()
            brent_states = {o["state"] for o in brent["available_origins"]}
            assert "Texas" not in brent_states
            assert "Scotland / Norway" in brent_states
    finally:
        reset_fueltrack_client(None)
        reset_rate_limits()
