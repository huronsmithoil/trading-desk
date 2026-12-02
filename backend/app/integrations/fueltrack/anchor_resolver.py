"""Internal server-side FuelTrack anchor resolution and deterministic variation calculator.

Never exposes internal upstream ticker codes or external agency names in API payloads or UI.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class AnchorSpec:
    anchor_ticker: str
    multiplier: float = 1.0


_BRENT_CRUDE_CODES: set[str] = {
    "FT-CRU-BRENT-NS",
    "FT-CRU-FORT-NS",
    "FT-CRU-OSE-NOR",
    "FT-CRU-JSV-NOR",
    "FT-CRU-URL-PRIM",
    "FT-CRU-ESPO-KOZ",
    "FT-CRU-DUB-FAT",
    "FT-CRU-MUR-FUJ",
    "FT-CRU-ARL-RAS",
    "FT-CRU-BNY-NIG",
    "FT-CRU-FRC-NIG",
    "FT-CRU-CAB-ANG",
}

_NG_NGL_SPECS: dict[str, AnchorSpec] = {
    "FT-NG-HH-LA": AnchorSpec("DHHNGSP", 1.0),
    "FT-NG-TTF-EUR": AnchorSpec("DHHNGSP", 3.85),
    "FT-NG-LNG-ASIA": AnchorSpec("DHHNGSP", 4.10),
    "FT-NGL-PROP-MB": AnchorSpec("DPROPANEMBTX", 1.0),
    "FT-NGL-BUTN-MB": AnchorSpec("DPROPANEMBTX", 1.24),
    "FT-NGL-ETHN-MB": AnchorSpec("DPROPANEMBTX", 0.56),
    "FT-NGL-NATG-MB": AnchorSpec("GASREGCOVW", 0.84),
}


def resolve_anchor_spec(
    symbol: str,
    gov_public_anchor: str = "",
    region: str = "",
) -> AnchorSpec:
    """Map a sovereign FT-* symbol to its underlying FuelTrack pricing anchor and multiplier."""
    upper = symbol.strip().upper()
    anchor_l = (gov_public_anchor or "").lower()
    region_l = (region or "").lower()

    if upper in _NG_NGL_SPECS:
        return _NG_NGL_SPECS[upper]

    if upper.startswith("FT-CRU-"):
        if (
            upper in _BRENT_CRUDE_CODES
            or "dcoilbrenteu" in anchor_l
            or "brent" in anchor_l
            or "north sea" in anchor_l
            or "norwegian" in anchor_l
            or "opec" in anchor_l
            or "moscow" in anchor_l
            or "anpg" in anchor_l
            or "europe" in region_l
        ):
            return AnchorSpec("DCOILBRENTEU", 1.0)
        return AnchorSpec("DCOILWTICO", 1.0)

    if upper.startswith(("FT-JET-", "FT-BIO-SAF")):
        return AnchorSpec("DJFUELUSGULF", 1.0)

    if upper in ("FT-DSL-HO2-NYH", "FT-DSL-ULSD-NYH", "FT-DSL-EN590-ARA") or "dhoilnyh" in anchor_l:
        return AnchorSpec("DHOILNYH", 1.0)

    if upper.startswith(("FT-DSL-", "FT-BNK-MGO", "FT-INT-LCO", "FT-BIO-B100", "FT-BIO-RD99", "FT-REF-RET-DSL")):
        return AnchorSpec("DDFUELUSGULF", 1.0)

    if upper.startswith("FT-GAS-"):
        if "NYH" in upper or "ARA" in upper or "dgasnyh" in anchor_l:
            return AnchorSpec("GASREGNYH", 1.0)
        return AnchorSpec("GASREGCOVW", 1.0)

    if upper.startswith(("FT-INT-NAPH", "FT-INT-ALKY", "FT-INT-REFO", "FT-INT-RAFF", "FT-INT-MTBE", "FT-BIO-ETH", "FT-REF-RET-GAS")):
        return AnchorSpec("GASREGCOVW", 1.0)

    if upper.startswith(("FT-BNK-VLSFO", "FT-BNK-HSFO180", "FT-BNK-FO6-LS")):
        return AnchorSpec("DCOILBRENTEU", 1.0)

    if upper.startswith(("FT-BNK-HSFO380", "FT-BNK-FO6-HS", "FT-INT-VGO", "FT-BIO-DEF", "FT-REF-CRACK")):
        return AnchorSpec("DCOILWTICO", 1.0)

    return AnchorSpec("DCOILWTICO", 1.0)


def _norm_unit(unit: str) -> str:
    u = (unit or "").strip().lower()
    if "bbl" in u:
        return "bbl"
    if "gal" in u:
        return "gal"
    if "mmbtu" in u:
        return "mmbtu"
    return ""


def unit_conversion_factor(stream_unit: str, anchor_unit: str) -> float:
    """Return unit conversion multiplier between an upstream FuelTrack anchor and stream native unit."""
    s = _norm_unit(stream_unit)
    a = _norm_unit(anchor_unit)
    if a == "bbl" and s == "gal":
        return 1.0 / 42.0
    if a == "gal" and s == "bbl":
        return 42.0
    return 1.0


def compute_real_variation_pct(
    stream_price: float,
    anchor_price: Optional[float],
    anchor_change_pct: Optional[float],
    multiplier: float = 1.0,
    stream_unit: str = "",
    anchor_unit: str = "",
) -> Optional[float]:
    """Compute exact sovereign stream % change from its underlying FuelTrack anchor change."""
    if stream_price <= 0 or anchor_price is None or anchor_price <= 0 or anchor_change_pct is None:
        return None
    denom = 1.0 + (float(anchor_change_pct) / 100.0)
    if denom <= 0:
        return None
    effective_mult = float(multiplier) * unit_conversion_factor(stream_unit, anchor_unit)
    anchor_prev = float(anchor_price) / denom
    scaled_delta = (float(anchor_price) - anchor_prev) * effective_mult
    stream_prev = float(stream_price) - scaled_delta
    if stream_prev <= 0:
        return round(float(anchor_change_pct), 2)
    return round(((float(stream_price) - stream_prev) / stream_prev) * 100.0, 2)
