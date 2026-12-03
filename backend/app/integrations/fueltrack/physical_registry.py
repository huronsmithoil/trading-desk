"""Deterministic physical Oil & Gas eligibility classification for sovereign FT-* streams."""
from __future__ import annotations

from typing import Any

# Sovereign non-Oil-&-Gas prefix categories (visible under scope=all / Todos)
SOVEREIGN_DERIVATIVE_PREFIXES: dict[str, str] = {
    "FT-GAS-": "Gasoline",
    "FT-DSL-": "Diesel & Distillates",
    "FT-JET-": "Jet Fuel",
    "FT-BNK-": "Marine Bunkers",
    "FT-BIO-": "Biofuels",
    "FT-INT-": "Intermediates",
    "FT-REF-": "Refined Products",
}

# Fallback curated physical Oil & Gas benchmarks when sovereign-156 is unavailable
CURATED_PHYSICAL_TICKERS: dict[str, tuple[str, str]] = {
    "CL=F": ("Crude Oil", "Crude Oil"),
    "BZ=F": ("Crude Oil", "Crude Oil"),
    "DCOILWTICO": ("Crude Oil", "Crude Oil"),
    "DCOILBRENTEU": ("Crude Oil", "Crude Oil"),
    "WCS_ALBERTA": ("Crude Oil", "Crude Oil"),
    "WTI": ("Crude Oil", "Crude Oil"),
    "BRENT": ("Crude Oil", "Crude Oil"),
    "MARS": ("Crude Oil", "Crude Oil"),
    "MAYA": ("Crude Oil", "Crude Oil"),
    "WTI_MIDLAND": ("Crude Oil", "Crude Oil"),
    "LLS": ("Crude Oil", "Crude Oil"),
    "BONNY_LIGHT": ("Crude Oil", "Crude Oil"),
    "DUBAI": ("Crude Oil", "Crude Oil"),
    "OMAN": ("Crude Oil", "Crude Oil"),
    "MURBAN": ("Crude Oil", "Crude Oil"),
    "URALS": ("Crude Oil", "Crude Oil"),
    "NG=F": ("Natural Gas & NGLs", "Natural Gas & NGLs"),
    "DHHNGSP": ("Natural Gas & NGLs", "Natural Gas & NGLs"),
    "DPROPANEMBTX": ("Natural Gas & NGLs", "Natural Gas & NGLs"),
    "NATURAL_GAS": ("Natural Gas & NGLs", "Natural Gas & NGLs"),
    "PROPANE": ("Natural Gas & NGLs", "Natural Gas & NGLs"),
    "TTF": ("Natural Gas & NGLs", "Natural Gas & NGLs"),
    "JKM": ("Natural Gas & NGLs", "Natural Gas & NGLs"),
}

# Explicit exclusions from physical Oil & Gas shipment section (still visible under scope=all)
EXCLUDED_PHYSICAL_TICKERS: set[str] = {
    "FT-CRU-MRY-JOSE",
    "FRED-DCOILWTICO",
    "HO=F",
    "RB=F",
    "DGASUSGULF",
    "DGASNYH",
    "DDFUELUSGULF",
    "DDFUELNYH",
    "DHOILNYH",
    "DJFUELUSGULF",
    "GASMIDCOVW",
    "GASPRMCOVW",
    "GASREGCOVW",
    "GASREGNYH",
    "HEATING_OIL",
    "GASOLINE",
    "RBOB",
    "ULSD",
    "DIESEL",
    "JET",
}

EXCLUDED_PHYSICAL_KEYWORDS: tuple[str, ...] = (
    "merey",
    "destilados",
    "gasolinas",
    "gasoline",
    "rbob",
    "diesel",
    "ulsd",
    "heating oil",
    "jet fuel",
    "kerosene",
    "ethanol",
    "retail",
    "refined",
    "rack",
    "biodiesel",
    "naphtha",
    "fuel oil",
)

NON_PHYSICAL_CLASSES: tuple[str, ...] = (
    "crypto",
    "cryptocurrency",
    "bitcoin",
    "ethereum",
    "indices",
    "index",
    "stock",
    "equities",
    "equity",
    "etf",
    "forex",
    "fx",
    "currency",
    "currencies",
    "metals",
    "precious metals",
    "gold",
    "silver",
    "copper",
    "bond",
    "bonds",
    "treasury",
    "rate",
    "rates",
    "macro",
    "macroeconomic",
    "agriculture",
    "softs",
    "grains",
    "livestock",
)

EQUITY_OR_ETF_TICKERS: set[str] = {
    "XLE", "USO", "UNG", "UCO", "SCO", "BOIL", "KOLD",
    "XOM", "CVX", "BP", "SHEL", "TTE", "COP", "EOG",
    "OXY", "SLB", "HAL", "BKR", "MPC", "VLO", "PSX",
    "KMI", "WMB", "EPD", "ET", "ENB", "TRP", "EQNR",
    "^GSPC", "^DJI", "^IXIC", "^VIX", "GC=F", "SI=F", "HG=F",
    "BTC-USD", "ETH-USD", "EURUSD=X",
}

NON_PRICE_VOLUME_KEYWORDS: tuple[str, ...] = (
    "stocks",
    "inventory",
    "inventories",
    "production",
    "rig count",
    "imports",
    "exports",
    "utilization",
    "storage",
    "capacity",
    "demand",
    "days of supply",
    "refinery input",
)


def _infer_physical_group(symbol: str, category: str, name: str) -> str:
    upper = symbol.upper()
    text = f"{category} {name}".lower()
    if upper.startswith("FT-NG-") or upper.startswith("FT-NGL-") or any(
        k in text for k in ("natural gas", "henry hub", "lng", "ngl", "propane", "butane", "ethane", "ttf", "jkm", "gases")
    ):
        return "Natural Gas & NGLs"
    return "Crude Oil"


def _normalize_display_category(raw_category: str, group: str) -> str:
    low = raw_category.strip().lower()
    if group == "Natural Gas & NGLs" or low in ("gases", "natural gas", "natural gas & ngls", "natural gas & lng"):
        return "Natural Gas & NGLs"
    if group == "Crude Oil" or low in ("crudos", "crude oil", "crude"):
        return "Crude Oil"
    return raw_category


def classify_market_item(
    raw: dict[str, Any],
    sovereign_codes: set[str] | None = None,
) -> dict[str, Any]:
    """Classify a FuelTrack record under strict FT-* sovereign Oil & Gas vs All rules."""
    symbol = str(
        raw.get("ft_code")
        or raw.get("symbol")
        or raw.get("ticker")
        or raw.get("code")
        or raw.get("name")
        or ""
    ).strip()
    upper = symbol.upper()
    name = str(raw.get("clean_name") or raw.get("name") or raw.get("product_name") or raw.get("description") or symbol).strip()
    raw_category = str(raw.get("category") or raw.get("family") or "Commodities").strip() or "Commodities"

    norm_text = f"{upper} {raw_category} {name} {raw.get('subcategory', '')}".lower()
    cat_lower = raw_category.lower()

    # Rule A0: Unified non-physical Digital catalog assets (commodities futures, spreads, FX)
    if raw.get("_digital_only") is True:
        return {
            "is_physical_eligible": False,
            "physical_group": None,
            "delivery_mode": "MARKET_REFERENCE",
            "category": raw_category,
        }

    # Rule A: Explicit Merey Exclusion (available only in Todos / MARKET_REFERENCE)
    if upper == "FT-CRU-MRY-JOSE" or "merey" in norm_text:
        return {
            "is_physical_eligible": False,
            "physical_group": None,
            "delivery_mode": "MARKET_REFERENCE",
            "category": "Crude Oil",
        }

    # Rule B: Sovereign Refined / Derivative Prefixes (available only in scope=all / Todos)
    for prefix, mapped_cat in SOVEREIGN_DERIVATIVE_PREFIXES.items():
        if upper.startswith(prefix):
            return {
                "is_physical_eligible": False,
                "physical_group": None,
                "delivery_mode": "MARKET_REFERENCE",
                "category": mapped_cat,
            }

    # Rule C: Sovereign Oil & Gas Physical (all 85 FT-CRU-* minus Merey + all 7 FT-NG-/FT-NGL-*)
    if upper.startswith("FT-CRU-"):
        return {
            "is_physical_eligible": True,
            "physical_group": "Crude Oil",
            "delivery_mode": "PHYSICAL_ELIGIBLE",
            "category": "Crude Oil",
        }

    if upper.startswith(("FT-NG-", "FT-NGL-")):
        return {
            "is_physical_eligible": True,
            "physical_group": "Natural Gas & NGLs",
            "delivery_mode": "PHYSICAL_ELIGIBLE",
            "category": "Natural Gas & NGLs",
        }

    # Rule D: Fallback non-FT records (when sovereign-156 is unavailable)
    if (
        upper in EXCLUDED_PHYSICAL_TICKERS
        or upper in EQUITY_OR_ETF_TICKERS
        or any(excl in norm_text for excl in EXCLUDED_PHYSICAL_KEYWORDS)
        or any(cls_kw in cat_lower for cls_kw in NON_PHYSICAL_CLASSES)
        or any(vol_kw in norm_text for vol_kw in NON_PRICE_VOLUME_KEYWORDS)
    ):
        return {
            "is_physical_eligible": False,
            "physical_group": None,
            "delivery_mode": "MARKET_REFERENCE",
            "category": raw_category,
        }

    if sovereign_codes and upper in sovereign_codes or raw.get("is_sovereign_physical") is True:
        group = _infer_physical_group(upper, raw_category, name)
        return {
            "is_physical_eligible": True,
            "physical_group": group,
            "delivery_mode": "PHYSICAL_ELIGIBLE",
            "category": _normalize_display_category(raw_category, group),
        }

    if upper in CURATED_PHYSICAL_TICKERS:
        group, default_cat = CURATED_PHYSICAL_TICKERS[upper]
        return {
            "is_physical_eligible": True,
            "physical_group": group,
            "delivery_mode": "PHYSICAL_ELIGIBLE",
            "category": default_cat,
        }

    oil_gas_keywords = (
        "crude", "wti", "brent", "natural gas", "henry hub", "lng", "ngl",
        "propane", "butane", "ethane", "heavy sour", "light sweet",
    )
    if any(kw in norm_text for kw in oil_gas_keywords):
        group = _infer_physical_group(upper, raw_category, name)
        return {
            "is_physical_eligible": True,
            "physical_group": group,
            "delivery_mode": "PHYSICAL_ELIGIBLE",
            "category": _normalize_display_category(raw_category, group),
        }

    return {
        "is_physical_eligible": False,
        "physical_group": None,
        "delivery_mode": "MARKET_REFERENCE",
        "category": raw_category,
    }
