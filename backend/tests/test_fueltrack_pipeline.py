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
