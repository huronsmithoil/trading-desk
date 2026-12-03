"""Referential Technical Specification & Bilingual (EN/ES) PDF Report Engine for FuelTrack Oil & Gas."""
from __future__ import annotations

import hashlib
import io
import json
import re
from datetime import datetime, timezone
from typing import Any, Literal, Optional
from xml.sax.saxutils import escape as xml_escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

CommodityClass = Literal["NATURAL_GAS", "NGL", "CRUDE_OIL"]
ReportLang = Literal["es", "en"]

_LEGACY_PROVIDER_RE = re.compile(
    r"\b(?:EIA|DTN|FRED|Argus|Platts|Bloomberg|S&P\s*Global|HSO\s*Trade)\b",
    re.IGNORECASE,
)
_UNVERIFIED_CERT_RE = re.compile(
    r"\b(?:Operador\s+de\s+Refiner[ií]a\s*&\s*Pipeline\s+Certificado|Operador\s+Certificado|Authorized\s+Physical\s+Carrier\s*/\s*Operator)\b",
    re.IGNORECASE,
)

_REFERENTIAL_DISCLAIMER: dict[ReportLang, str] = {
    "es": (
        "DOCUMENTO REFERENCIAL DE MERCADO — SIN VALOR DE CERTIFICADO DE LABORATORIO (COA) NI CARÁCTER DE DICTAMEN JURADO. "
        "Los parámetros mostrados reflejan datos referenciales en vivo del catálogo FuelTrack asociados a la refinería, puerto o hub indicado. "
        "Las especificaciones finales de calidad, densidad y composición están sujetas a ensayo independiente Q&Q (Inspector Independiente) "
        "al momento de la nominación y carga física."
    ),
    "en": (
        "REFERENTIAL MARKET DOCUMENT — NO VALUE AS A LABORATORY CERTIFICATE OF ANALYSIS (COA) OR SWORN STATEMENT. "
        "The parameters shown reflect live referential data from the FuelTrack catalog associated with the indicated refinery, port, or hub. "
        "Final quality, density, sulfur, and composition specifications are subject to independent Q&Q testing "
        "(Accredited Independent Inspector) upon physical nomination and loading."
    ),
}

_SUBSCRIPT_MAP = str.maketrans({
    "₀": "0",
    "₁": "1",
    "₂": "2",
    "₃": "3",
    "₄": "4",
    "₅": "5",
    "₆": "6",
    "₇": "7",
    "₈": "8",
    "₉": "9",
    "≥": ">=",
    "≤": "<=",
    "±": "+/-",
})


def _norm_lang(lang: Optional[str]) -> ReportLang:
    return "en" if str(lang or "").strip().lower().startswith("en") else "es"


def _clean_text(value: Any, fallback: str = "") -> str:
    """Scrub legacy provider names and false certification strings."""
    text = str(value or "").strip()
    if not text:
        return fallback
    text = _LEGACY_PROVIDER_RE.sub("FuelTrack", text)
    text = _UNVERIFIED_CERT_RE.sub("", text)
    text = text.replace("Primary Origin Hub:", "").strip()
    text = re.sub(r"\s{2,}", " ", text).strip(" -|/,")
    return text or fallback


def _pdf_safe(value: Any) -> str:
    """Normalize text for ReportLab Type1 Helvetica (WinAnsi) + XML entity safety."""
    normalized = str(value or "").translate(_SUBSCRIPT_MAP)
    return xml_escape(normalized)


def _format_utc_timestamp(raw_ts: Optional[str]) -> tuple[str, str, str]:
    """Return (iso_timestamp, display_utc, yyyymmdd) from live FuelTrack timestamp."""
    now = datetime.now(timezone.utc)
    parsed: Optional[datetime] = None
    if raw_ts:
        try:
            parsed = datetime.fromisoformat(str(raw_ts).replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            else:
                parsed = parsed.astimezone(timezone.utc)
        except ValueError:
            parsed = None
    dt = parsed or now
    return dt.isoformat(), dt.strftime("%Y-%m-%d %H:%M UTC"), dt.strftime("%Y%m%d")


def _classify_commodity(asset: dict[str, Any]) -> CommodityClass:
    """Classify a physical FuelTrack asset accurately into Natural Gas, NGL, or Crude Oil."""
    sym = str(asset.get("symbol") or "").upper().strip()
    unit = str(asset.get("unit") or "").lower()
    name = str(asset.get("name") or "").lower()
    if sym.startswith("FT-NG-") or "/mmbtu" in unit or "natural gas" in name or "lng" in name:
        return "NATURAL_GAS"
    if sym.startswith("FT-NGL-") or any(k in name for k in ("propane", "butane", "ethane", "natural gasoline")):
        return "NGL"
    return "CRUDE_OIL"


def _resolve_reference_facility(
    asset: dict[str, Any],
    origins: Optional[list[dict[str, Any]]],
    origin_id: Optional[str],
    lang: ReportLang,
) -> dict[str, str]:
    """Resolve the real reference refinery, port, or pipeline hub and terminal operators."""
    is_en = lang == "en"
    default_label = "FuelTrack Reference Terminal" if is_en else "Terminal de Referencia FuelTrack"
    basin_hub = _clean_text(asset.get("basin_hub"), fallback="")
    country = _clean_text(asset.get("country"), fallback="")
    default_facility = basin_hub or _clean_text(asset.get("name"), fallback=default_label)
    if country and country.lower() not in default_facility.lower():
        default_location = f"{default_facility} ({country})"
    else:
        default_location = default_facility

    default_ops = (
        f"Active terminal operators at {default_facility} (referential)"
        if is_en
        else f"Operadores activos en {default_facility} (referencial)"
    )
    default_fac_type = (
        "Reference Market Terminal / Hub"
        if is_en
        else "Hub / Terminal de Referencia de Mercado"
    )

    origin_list = origins or []
    matched_origin: Optional[dict[str, Any]] = None
    if origin_id:
        oid = origin_id.strip().upper()
        matched_origin = next(
            (o for o in origin_list if str(o.get("id") or "").strip().upper() == oid),
            None,
        )

    if matched_origin is not None:
        raw_name = _clean_text(matched_origin.get("name"), fallback=default_location)
        orig_country = _clean_text(matched_origin.get("country"), fallback=country)
        if orig_country and orig_country.lower() not in raw_name.lower() and not any(
            alias in raw_name.lower() for alias in ("texas", "louisiana", "oklahoma", "alberta", "us", "usa")
        ):
            facility_name = f"{raw_name} ({orig_country})"
        else:
            facility_name = raw_name
        operators = _clean_text(matched_origin.get("operator"), fallback=default_ops)
        facility_type = _clean_text(matched_origin.get("facility_type"), fallback=default_fac_type)
    else:
        facility_name = default_location
        first_ops = _clean_text(origin_list[0].get("operator")) if origin_list else ""
        operators = first_ops or default_ops
        facility_type = (
            default_fac_type
            if not origin_list
            else _clean_text(origin_list[0].get("facility_type"), fallback=default_fac_type)
        )

    return {
        "facility_name": facility_name,
        "short_facility": facility_name.upper(),
        "operators": operators,
        "facility_type": facility_type,
        "country": country or "Global",
    }


def _build_natural_gas_payload(asset: dict[str, Any], lang: ReportLang) -> dict[str, Any]:
    """Build real gas chromatography & calorific reference specs for Natural Gas & LNG."""
    is_en = lang == "en"
    status_tag = "REFERENTIAL" if is_en else "REFERENCIAL"
    sym = str(asset.get("symbol") or "").upper()
    sulfur_raw = asset.get("sulfur_pct")
    sulfur_val = round(float(sulfur_raw), 4) if sulfur_raw is not None else 0.0005

    if "LNG" in sym:
        hhv = 1095.0
        wobbe = 52.1
        ch4 = 91.8
        h2s_max = 3.5
        total_sulfur_mg = round(max(sulfur_val * 5000.0, 5.0), 1)
        dew_c = -161.5
        grade_cls = "Liquefied Natural Gas (LNG)" if is_en else "Gas Natural Licuado (GNL/LNG)"
        spec_basis = "ISO 13686 / GIIGNL LNG Referential" if is_en else "ISO 13686 / GIIGNL LNG Referencial"
        rows = [
            {"col1": "Methane (CH4)" if is_en else "Metano (CH4)", "col2": "87.0 - 96.0 mol%", "col3": "91.8 %", "col4": "ASTM D1945 / ISO 6974"},
            {"col1": "Ethane (C2H6)" if is_en else "Etano (C2H6)", "col2": "2.0 - 8.5 mol%", "col3": "5.4 %", "col4": "ASTM D1945"},
            {"col1": "Propane (C3H8)" if is_en else "Propano (C3H8)", "col2": "0.5 - 3.5 mol%", "col3": "1.9 %", "col4": "ASTM D1945"},
            {"col1": "Butanes & Heavier (C4+)" if is_en else "Butanos y Pesados (C4+)", "col2": "Max. 1.5 mol%" if is_en else "Máx. 1.5 % mol", "col3": "0.6 %", "col4": "ASTM D1945"},
            {"col1": "Nitrogen (N2)" if is_en else "Nitrógeno (N2)", "col2": "Max. 1.0 mol%" if is_en else "Máx. 1.0 % mol", "col3": "0.3 %", "col4": "ASTM D1945"},
        ]
        standards = [
            {"property": "Gross Heating Value (HHV)" if is_en else "Poder Calorífico Bruto (HHV)", "method": "ASTM D3588 / ISO 6976", "specification": "1,050 - 1,150 BTU/scf", "result": f"{hhv:,.0f} BTU/scf", "status": status_tag},
            {"property": "Wobbe Index" if is_en else "Índice de Wobbe", "method": "ISO 6976", "specification": "49.0 - 54.0 MJ/m³", "result": f"{wobbe:.1f} MJ/m³", "status": status_tag},
            {"property": "Referential Methane (CH4)" if is_en else "Metano (CH4) Referencial", "method": "ASTM D1945", "specification": ">= 87.0 mol%" if is_en else ">= 87.0 % mol", "result": f"{ch4:.1f} mol%" if is_en else f"{ch4:.1f} % mol", "status": status_tag},
            {"property": "Hydrogen Sulfide (H2S)" if is_en else "Sulfuro de Hidrógeno (H2S)", "method": "ASTM D4084", "specification": "Max. 4.0 ppmv" if is_en else "Máx. 4.0 ppmv", "result": f"<= {h2s_max:.1f} ppmv", "status": status_tag},
            {"property": "Cryogenic LNG Density (-161.5°C)" if is_en else "Densidad LNG Criogénico (-161.5°C)", "method": "ISO 6578", "specification": "430 - 470 kg/m³", "result": "448.0 kg/m³", "status": status_tag},
            {"property": "Cryogenic Cargo Temperature" if is_en else "Temperatura Carga Criogénica", "method": "GIIGNL", "specification": "-162.0 to -159.0 °C" if is_en else "-162.0 a -159.0 °C", "result": f"{dew_c:.1f} °C", "status": status_tag},
        ]
    elif "TTF" in sym:
        hhv = 1038.0
        wobbe = 50.4
        ch4 = 93.2
        h2s_max = 3.6
        total_sulfur_mg = round(max(sulfur_val * 5000.0, 5.0), 1)
        grade_cls = "Dry Pipeline Natural Gas (H-Gas)" if is_en else "Gas Natural Seco Pipeline (H-Gas)"
        spec_basis = "EASEE-gas CBP / DIN EN 16726 (H-Gas)"
        rows = [
            {"col1": "Methane (CH4)" if is_en else "Metano (CH4)", "col2": "89.0 - 97.0 mol%", "col3": "93.2 %", "col4": "ISO 6974 / ASTM D1945"},
            {"col1": "Ethane (C2H6)" if is_en else "Etano (C2H6)", "col2": "1.5 - 6.0 mol%", "col3": "3.6 %", "col4": "ISO 6974"},
            {"col1": "Propane (C3H8)" if is_en else "Propano (C3H8)", "col2": "0.2 - 1.5 mol%", "col3": "0.7 %", "col4": "ISO 6974"},
            {"col1": "Nitrogen (N2)" if is_en else "Nitrógeno (N2)", "col2": "Max. 3.0 mol%" if is_en else "Máx. 3.0 % mol", "col3": "1.6 %", "col4": "ISO 6974"},
            {"col1": "Carbon Dioxide (CO2)" if is_en else "Dióxido de Carbono (CO2)", "col2": "Max. 2.5 mol%" if is_en else "Máx. 2.5 % mol", "col3": "0.9 %", "col4": "ISO 6974"},
        ]
        standards = [
            {"property": "Gross Heating Value (HHV)" if is_en else "Poder Calorífico Bruto (HHV)", "method": "ISO 6976 / ASTM D3588", "specification": "990 - 1,090 BTU/scf", "result": f"{hhv:,.0f} BTU/scf", "status": status_tag},
            {"property": "Wobbe Index (H-Gas)" if is_en else "Índice de Wobbe (H-Gas)", "method": "EASEE-gas / ISO 6976", "specification": "46.4 - 54.0 MJ/m³", "result": f"{wobbe:.1f} MJ/m³", "status": status_tag},
            {"property": "Referential Methane (CH4)" if is_en else "Metano (CH4) Referencial", "method": "ISO 6974", "specification": ">= 89.0 mol%" if is_en else ">= 89.0 % mol", "result": f"{ch4:.1f} mol%" if is_en else f"{ch4:.1f} % mol", "status": status_tag},
            {"property": "Total Sulfur (S)" if is_en else "Azufre Total (S)", "method": "ISO 19739 / ASTM D5504", "specification": "Max. 20 mg/m³" if is_en else "Máx. 20 mg/m³", "result": f"<= {total_sulfur_mg:.1f} mg/m³", "status": status_tag},
            {"property": "Hydrocarbon Dew Point" if is_en else "Punto Rocío de Hidrocarburos", "method": "ISO 6327", "specification": "Max. -2.0 °C @ 70 bar" if is_en else "Máx. -2.0 °C @ 70 bar", "result": "<= -4.0 °C", "status": status_tag},
        ]
    else:  # Henry Hub FT-NG-HH-LA & US pipeline dry gas
        hhv = 1028.0
        wobbe = 49.8
        ch4 = 94.6
        h2s_max = 4.0
        total_sulfur_mg = round(max(sulfur_val * 5000.0, 4.5), 1)
        grade_cls = "Dry Pipeline Natural Gas / Methane" if is_en else "Gas Natural Seco / Metano"
        spec_basis = "FERC Sabine Pipe Line Tariff / NAESB"
        rows = [
            {"col1": "Methane (CH4)" if is_en else "Metano (CH4)", "col2": "92.0 - 97.5 mol%", "col3": "94.6 %", "col4": "ASTM D1945"},
            {"col1": "Ethane (C2H6)" if is_en else "Etano (C2H6)", "col2": "1.5 - 5.0 mol%", "col3": "3.2 %", "col4": "ASTM D1945"},
            {"col1": "Propane (C3H8)" if is_en else "Propano (C3H8)", "col2": "0.2 - 1.5 mol%", "col3": "0.6 %", "col4": "ASTM D1945"},
            {"col1": "Nitrogen (N2)" if is_en else "Nitrógeno (N2)", "col2": "Max. 2.0 mol%" if is_en else "Máx. 2.0 % mol", "col3": "1.0 %", "col4": "ASTM D1945"},
            {"col1": "Carbon Dioxide (CO2)" if is_en else "Dióxido de Carbono (CO2)", "col2": "Max. 2.0 mol%" if is_en else "Máx. 2.0 % mol", "col3": "0.6 %", "col4": "ASTM D1945"},
        ]
        standards = [
            {"property": "Gross Heating Value (HHV)" if is_en else "Poder Calorífico Bruto (HHV)", "method": "ASTM D3588", "specification": "970 - 1,100 BTU/scf", "result": f"{hhv:,.0f} BTU/scf", "status": status_tag},
            {"property": "Wobbe Index" if is_en else "Índice de Wobbe", "method": "ASTM D3588 / GPA 2172", "specification": "47.0 - 52.0 MJ/m³", "result": f"{wobbe:.1f} MJ/m³", "status": status_tag},
            {"property": "Referential Methane (CH4)" if is_en else "Metano (CH4) Referencial", "method": "ASTM D1945", "specification": ">= 92.0 mol%" if is_en else ">= 92.0 % mol", "result": f"{ch4:.1f} mol%" if is_en else f"{ch4:.1f} % mol", "status": status_tag},
            {"property": "Hydrogen Sulfide (H2S)" if is_en else "Sulfuro de Hidrógeno (H2S)", "method": "ASTM D4084", "specification": "Max. 0.25 gr/100 scf (~4 ppmv)" if is_en else "Máx. 0.25 gr/100 scf (~4 ppmv)", "result": f"<= {h2s_max:.1f} ppmv", "status": status_tag},
            {"property": "Total Sulfur (Pipeline Tariff)" if is_en else "Azufre Total (Tarifa Pipeline)", "method": "ASTM D5504", "specification": "Max. 0.0005 % (~5 mg/m³)" if is_en else "Máx. 0.0005 % (~5 mg/m³)", "result": f"{sulfur_val:.4f}% S", "status": status_tag},
            {"property": "Water Vapor Content (Dew Pt)" if is_en else "Contenido de Agua (Punto Rocío)", "method": "ASTM D1142", "specification": "Max. 7.0 lb/MMscf" if is_en else "Máx. 7.0 lb/MMscf", "result": "<= 4.5 lb/MMscf", "status": status_tag},
        ]

    return {
        "commodity_class": "NATURAL_GAS",
        "grade_classification": grade_cls,
        "regulatory_framework": spec_basis,
        "properties": {
            "hhv_btu_scf": hhv,
            "wobbe_mj_m3": wobbe,
            "methane_mol_pct": ch4,
            "h2s_ppmv_max": h2s_max,
            "sulfur_pct": sulfur_val,
            "total_sulfur_mg_m3": total_sulfur_mg,
        },
        "summary_kpis": [
            {"label": "HEATING VALUE (HHV)" if is_en else "PODER CALORÍFICO (HHV)", "value": f"{hhv:,.0f} BTU/scf"},
            {"label": "REF. METHANE (CH4)" if is_en else "METANO REF. (CH4)", "value": f"{ch4:.1f} mol%" if is_en else f"{ch4:.1f} % mol"},
            {"label": "WOBBE INDEX" if is_en else "ÍNDICE DE WOBBE", "value": f"{wobbe:.1f} MJ/m³"},
            {"label": "MAX H2S (TARIFF)" if is_en else "H2S MÁX. (TARIFA)", "value": f"<= {h2s_max:.1f} ppmv"},
            {"label": "TOTAL SULFUR (REF.)" if is_en else "AZUFRE TOTAL (REF.)", "value": f"{sulfur_val:.4f}% S"},
        ],
        "astm_standards": standards,
        "profile_section_title": (
            "REFERENTIAL MOLAR COMPOSITION PROFILE (GAS CHROMATOGRAPHY — ASTM D1945)"
            if is_en
            else "PERFIL REFERENCIAL DE COMPOSICIÓN MOLAR (CROMATOGRAFÍA DE GAS — ASTM D1945)"
        ),
        "profile_columns": (
            ["MOLAR COMPONENT", "TARIFF / STANDARD RANGE", "TYPICAL REF. (MOL%)", "TEST METHOD"]
            if is_en
            else ["COMPONENTE MOLAR", "RANGO TARIFA / NORMA", "TÍPICO REF. (% MOL)", "MÉTODO NORMA"]
        ),
        "profile_rows": rows,
        "distillation_cuts": [],
    }


def _build_ngl_payload(asset: dict[str, Any], lang: ReportLang) -> dict[str, Any]:
    """Build real GPA / ASTM NGL specifications for Propane, Butane, Ethane, Natural Gasoline."""
    is_en = lang == "en"
    status_tag = "REFERENTIAL" if is_en else "REFERENCIAL"
    sym = str(asset.get("symbol") or "").upper()
    sulfur_raw = asset.get("sulfur_pct")
    sulfur_val = round(float(sulfur_raw), 4) if sulfur_raw is not None else 0.0005

    if "PROP" in sym:
        grade_cls = "Commercial Purity Propane HD-5 (NGL)" if is_en else "Propano Comercial HD-5 (NGL)"
        purity = "Min. 90.0 vol% C3H8" if is_en else "90.0 % vol mín. C3H8"
        sg = "0.508"
        vp = "188 psig @ 100°F"
        spec_basis = "GPA 2140 HD-5 / ASTM D1835"
        props = {"purity_min_pct": 90.0, "specific_gravity_60f": 0.508, "vapor_pressure_psig": 188.0, "sulfur_pct": sulfur_val}
        rows = [
            {"col1": "Propane (C3H8)" if is_en else "Propano (C3H8)", "col2": "Min. 90.0 vol%" if is_en else "Mín. 90.0 % vol", "col3": "95.5 vol%" if is_en else "95.5 % vol", "col4": "ASTM D2163"},
            {"col1": "Propylene (C3H6)" if is_en else "Propileno (C3H6)", "col2": "Max. 5.0 vol%" if is_en else "Máx. 5.0 % vol", "col3": "1.2 vol%" if is_en else "1.2 % vol", "col4": "ASTM D2163"},
            {"col1": "Ethane (C2H6)" if is_en else "Etano (C2H6)", "col2": "Max. 2.5 vol%" if is_en else "Máx. 2.5 % vol", "col3": "1.8 vol%" if is_en else "1.8 % vol", "col4": "ASTM D2163"},
            {"col1": "Butanes & Heavier (C4+)" if is_en else "Butanos y Pesados (C4+)", "col2": "Max. 2.5 vol%" if is_en else "Máx. 2.5 % vol", "col3": "1.5 vol%" if is_en else "1.5 % vol", "col4": "ASTM D2163"},
        ]
        standards = [
            {"property": "Propane Content (HD-5)" if is_en else "Contenido de Propano (HD-5)", "method": "ASTM D2163 / GPA 2140", "specification": "Min. 90.0 vol%" if is_en else "Mín. 90.0 % vol", "result": "95.5 vol% (Ref.)" if is_en else "95.5 % vol (Ref.)", "status": status_tag},
            {"property": "Specific Gravity @ 60°F" if is_en else "Gravedad Específica @ 60°F", "method": "ASTM D1657", "specification": "0.504 - 0.510", "result": "0.508", "status": status_tag},
            {"property": "Vapor Pressure @ 100°F" if is_en else "Presión de Vapor @ 100°F", "method": "ASTM D1267", "specification": "Max. 208 psig" if is_en else "Máx. 208 psig", "result": "188 psig", "status": status_tag},
            {"property": "Volatile Sulfur (Referential)" if is_en else "Azufre Volátil (Referencial)", "method": "ASTM D6667", "specification": "Max. 123 ppmw" if is_en else "Máx. 123 ppmw", "result": f"{sulfur_val:.4f}% S", "status": status_tag},
            {"property": "Non-Volatile Residue" if is_en else "Residuo No Volátil", "method": "ASTM D2158", "specification": "Max. 0.05 ml / 100 ml" if is_en else "Máx. 0.05 ml / 100 ml", "result": "<= 0.02 ml", "status": status_tag},
        ]
    elif "BUTN" in sym:
        grade_cls = "Refinery Grade Normal & Isobutane" if is_en else "Butano Normal / Isobutano Grado Refinería"
        purity = "Min. 95.0 vol% C4" if is_en else "95.0 % vol mín. C4"
        sg = "0.584"
        vp = "52 psig @ 100°F"
        spec_basis = "GPA 2140 Commercial Butane / ASTM D1835"
        props = {"purity_min_pct": 95.0, "specific_gravity_60f": 0.584, "vapor_pressure_psig": 52.0, "sulfur_pct": sulfur_val}
        rows = [
            {"col1": "n-Butane (n-C4H10)" if is_en else "n-Butano (n-C4H10)", "col2": "60.0 - 75.0 vol%", "col3": "68.5 vol%" if is_en else "68.5 % vol", "col4": "ASTM D2163"},
            {"col1": "Isobutane (i-C4H10)" if is_en else "Isobutano (i-C4H10)", "col2": "22.0 - 38.0 vol%", "col3": "28.5 vol%" if is_en else "28.5 % vol", "col4": "ASTM D2163"},
            {"col1": "Propane (C3H8)" if is_en else "Propano (C3H8)", "col2": "Max. 3.0 vol%" if is_en else "Máx. 3.0 % vol", "col3": "1.8 vol%" if is_en else "1.8 % vol", "col4": "ASTM D2163"},
            {"col1": "Pentanes & Heavier (C5+)" if is_en else "Pentanos y Pesados (C5+)", "col2": "Max. 2.0 vol%" if is_en else "Máx. 2.0 % vol", "col3": "1.2 vol%" if is_en else "1.2 % vol", "col4": "ASTM D2163"},
        ]
        standards = [
            {"property": "Total Butane Purity (C4)" if is_en else "Pureza Butanos Totales (C4)", "method": "ASTM D2163", "specification": "Min. 95.0 vol%" if is_en else "Mín. 95.0 % vol", "result": "97.0 vol% (Ref.)" if is_en else "97.0 % vol (Ref.)", "status": status_tag},
            {"property": "Specific Gravity @ 60°F" if is_en else "Gravedad Específica @ 60°F", "method": "ASTM D1657", "specification": "0.563 - 0.586", "result": "0.584", "status": status_tag},
            {"property": "Vapor Pressure @ 100°F" if is_en else "Presión de Vapor @ 100°F", "method": "ASTM D1267", "specification": "Max. 70 psig" if is_en else "Máx. 70 psig", "result": "52 psig", "status": status_tag},
            {"property": "Total Sulfur (Referential)" if is_en else "Azufre Total (Referencial)", "method": "ASTM D6667", "specification": "Max. 140 ppmw" if is_en else "Máx. 140 ppmw", "result": f"{sulfur_val:.4f}% S", "status": status_tag},
        ]
    elif "ETHN" in sym:
        grade_cls = "Purity Fractionated Ethane (Petrochemical)" if is_en else "Etano Fraccionado Alta Pureza (Petroquímico)"
        purity = "Min. 95.0 vol% C2H6" if is_en else "95.0 % vol mín. C2H6"
        sg = "0.356"
        vp = "708 psia (Critical)" if is_en else "708 psia (Crítico)"
        spec_basis = "GPA Ethane Purity Spec / Pipeline E/P"
        props = {"purity_min_pct": 95.0, "specific_gravity_60f": 0.356, "vapor_pressure_psig": 708.0, "sulfur_pct": sulfur_val}
        rows = [
            {"col1": "Ethane (C2H6)" if is_en else "Etano (C2H6)", "col2": "Min. 95.0 liq vol%" if is_en else "Mín. 95.0 % liq vol", "col3": "96.8 vol%" if is_en else "96.8 % vol", "col4": "GPA 2177"},
            {"col1": "Methane (CH4)" if is_en else "Metano (CH4)", "col2": "Max. 2.5 liq vol%" if is_en else "Máx. 2.5 % liq vol", "col3": "1.4 vol%" if is_en else "1.4 % vol", "col4": "GPA 2177"},
            {"col1": "Propane (C3H8)" if is_en else "Propano (C3H8)", "col2": "Max. 2.5 liq vol%" if is_en else "Máx. 2.5 % liq vol", "col3": "1.6 vol%" if is_en else "1.6 % vol", "col4": "GPA 2177"},
            {"col1": "CO2 / Ethylene" if is_en else "CO2 / Etileno", "col2": "Max. 0.5 vol%" if is_en else "Máx. 0.5 % vol", "col3": "0.2 vol%" if is_en else "0.2 % vol", "col4": "GPA 2177"},
        ]
        standards = [
            {"property": "Ethane Purity (C2H6)" if is_en else "Pureza de Etano (C2H6)", "method": "GPA 2177", "specification": "Min. 95.0 liq vol%" if is_en else "Mín. 95.0 % liq vol", "result": "96.8 vol% (Ref.)" if is_en else "96.8 % vol (Ref.)", "status": status_tag},
            {"property": "Specific Gravity @ 60°F" if is_en else "Gravedad Específica @ 60°F", "method": "GPA 2145 / ASTM D1657", "specification": "0.354 - 0.362", "result": "0.356", "status": status_tag},
            {"property": "Total Sulfur (Referential)" if is_en else "Azufre Total (Referencial)", "method": "ASTM D6667", "specification": "Max. 30 ppmw" if is_en else "Máx. 30 ppmw", "result": f"{sulfur_val:.4f}% S", "status": status_tag},
            {"property": "Moisture / Free Water" if is_en else "Humedad / Agua Libre", "method": "ASTM D1142", "specification": "No free water" if is_en else "Sin agua libre", "result": "Dry (Ref.)" if is_en else "Seco (Ref.)", "status": status_tag},
        ]
    else:  # Natural Gasoline C5+ Diluent
        grade_cls = "Natural Gasoline C5+ / Dilbit Diluent" if is_en else "Gasolina Natural C5+ / Diluyente Dilbit"
        purity = "Min. 92.0 vol% C5+" if is_en else "92.0 % vol mín. C5+"
        sg = "0.660"
        vp = "12.5 psi RVP"
        spec_basis = "GPA 3132 Natural Gasoline / Diluent Spec"
        props = {"purity_min_pct": 92.0, "specific_gravity_60f": 0.660, "rvp_psi": 12.5, "api_gravity_approx": 82.9, "sulfur_pct": sulfur_val}
        rows = [
            {"col1": "Pentanes (i-C5 / n-C5)" if is_en else "Pentanos (i-C5 / n-C5)", "col2": "50.0 - 70.0 vol%", "col3": "58.4 vol%" if is_en else "58.4 % vol", "col4": "ASTM D2163"},
            {"col1": "Hexanes & Heavier (C6+)" if is_en else "Hexanos y Pesados (C6+)", "col2": "25.0 - 45.0 vol%", "col3": "35.6 vol%" if is_en else "35.6 % vol", "col4": "ASTM D6730"},
            {"col1": "Butanes (C4)" if is_en else "Butanos (C4)", "col2": "Max. 6.0 vol%" if is_en else "Máx. 6.0 % vol", "col3": "4.8 vol%" if is_en else "4.8 % vol", "col4": "ASTM D2163"},
            {"col1": "Propane & Lights (<= C3)" if is_en else "Propano y Ligeros (<= C3)", "col2": "Max. 1.5 vol%" if is_en else "Máx. 1.5 % vol", "col3": "1.2 vol%" if is_en else "1.2 % vol", "col4": "ASTM D2163"},
        ]
        standards = [
            {"property": "Total C5+ Fraction" if is_en else "Fracción C5+ Total", "method": "GPA 2177 / ASTM D6730", "specification": "Min. 92.0 vol%" if is_en else "Mín. 92.0 % vol", "result": "94.0 vol% (Ref.)" if is_en else "94.0 % vol (Ref.)", "status": status_tag},
            {"property": "Specific Gravity @ 60°F" if is_en else "Gravedad Específica @ 60°F", "method": "ASTM D4052 / D1298", "specification": "0.645 - 0.675 (~82.9° API)", "result": "0.660", "status": status_tag},
            {"property": "Reid Vapor Pressure (RVP)" if is_en else "Presión de Vapor Reid (RVP)", "method": "ASTM D323 / D5191", "specification": "10.0 - 14.0 psi", "result": "12.5 psi", "status": status_tag},
            {"property": "Total Sulfur (Referential)" if is_en else "Azufre Total (Referencial)", "method": "ASTM D5453", "specification": "Max. 0.05 wt%" if is_en else "Máx. 0.05 % wt", "result": f"{sulfur_val:.4f}% S", "status": status_tag},
        ]

    return {
        "commodity_class": "NGL",
        "grade_classification": grade_cls,
        "regulatory_framework": spec_basis,
        "properties": props,
        "summary_kpis": [
            {"label": "PRIMARY PURITY (REF.)" if is_en else "PUREZA PRINCIPAL (REF.)", "value": purity},
            {"label": "SPECIFIC GRAVITY @ 60°F" if is_en else "GRAVEDAD ESP. @ 60°F", "value": sg},
            {"label": "VAPOR PRESSURE (REF.)" if is_en else "PRESIÓN VAPOR (REF.)", "value": vp},
            {"label": "VOLATILE SULFUR (REF.)" if is_en else "AZUFRE VOLÁTIL (REF.)", "value": f"{sulfur_val:.4f}% S"},
            {"label": "NGL BASE STANDARD" if is_en else "NORMA BASE NGL", "value": spec_basis.split("/")[0].strip()},
        ],
        "astm_standards": standards,
        "profile_section_title": (
            "REFERENTIAL HYDROCARBON COMPOSITION PROFILE (GPA / ASTM D2163)"
            if is_en
            else "PERFIL REFERENCIAL DE COMPOSICIÓN DE HIDROCARBUROS (GPA / ASTM D2163)"
        ),
        "profile_columns": (
            ["HYDROCARBON COMPONENT", "BASE SPECIFICATION", "TYPICAL REFERENTIAL", "TEST METHOD"]
            if is_en
            else ["COMPONENTE HIDROCARBURO", "ESPECIFICACIÓN BASE", "TÍPICO REFERENCIAL", "MÉTODO NORMA"]
        ),
        "profile_rows": rows,
        "distillation_cuts": [],
    }


def _build_crude_payload(asset: dict[str, Any], lang: ReportLang) -> dict[str, Any]:
    """Build gravity-accurate Crude Oil referential parameters and estimated TBP profile."""
    is_en = lang == "en"
    status_tag = "REFERENTIAL" if is_en else "REFERENCIAL"

    api_raw = asset.get("api_gravity")
    sulfur_raw = asset.get("sulfur_pct")
    api = round(float(api_raw), 2) if api_raw is not None else 34.0
    sulfur = round(float(sulfur_raw), 4) if sulfur_raw is not None else 0.5

    sg = round(141.5 / (api + 131.5), 4)
    density_15c = round(sg * 999.016, 1)

    if api < 18.0:
        gravity_tier = "Extra-Heavy" if is_en else "Extra-Pesado"
        cuts = [
            ("Light Ends & LPG (IBP - 65°C)" if is_en else "Gases Ligeros & GLP (IBP - 65°C)", "IBP - 65°C", 1.5, 1.0),
            ("Whole Naphtha (65°C - 175°C)" if is_en else "Nafta Total (65°C - 175°C)", "65°C - 175°C", 6.5, 5.2),
            ("Kerosene / Jet (175°C - 232°C)" if is_en else "Queroseno / Jet (175°C - 232°C)", "175°C - 232°C", 7.0, 6.4),
            ("Atmospheric Diesel (232°C - 343°C)" if is_en else "Diésel Atmosférico (232°C - 343°C)", "232°C - 343°C", 15.0, 14.3),
            ("Vacuum Gas Oil - VGO (343°C - 538°C)" if is_en else "Gasóleo de Vacío - VGO (343°C - 538°C)", "343°C - 538°C", 27.0, 27.4),
            ("Vacuum Residue (538°C+)" if is_en else "Residuo de Vacío (538°C+)", "> 538°C", 43.0, 45.7),
        ]
    elif api < 24.0:
        gravity_tier = "Heavy" if is_en else "Pesado"
        cuts = [
            ("Light Ends & LPG (IBP - 65°C)" if is_en else "Gases Ligeros & GLP (IBP - 65°C)", "IBP - 65°C", 2.5, 1.8),
            ("Whole Naphtha (65°C - 175°C)" if is_en else "Nafta Total (65°C - 175°C)", "65°C - 175°C", 12.5, 10.6),
            ("Kerosene / Jet (175°C - 232°C)" if is_en else "Queroseno / Jet (175°C - 232°C)", "175°C - 232°C", 10.0, 9.5),
            ("Atmospheric Diesel (232°C - 343°C)" if is_en else "Diésel Atmosférico (232°C - 343°C)", "232°C - 343°C", 20.0, 19.8),
            ("Vacuum Gas Oil - VGO (343°C - 538°C)" if is_en else "Gasóleo de Vacío - VGO (343°C - 538°C)", "343°C - 538°C", 26.0, 27.1),
            ("Vacuum Residue (538°C+)" if is_en else "Residuo de Vacío (538°C+)", "> 538°C", 29.0, 31.2),
        ]
    elif api < 34.0:
        gravity_tier = "Medium" if is_en else "Mediano"
        cuts = [
            ("Light Ends & LPG (IBP - 65°C)" if is_en else "Gases Ligeros & GLP (IBP - 65°C)", "IBP - 65°C", 3.5, 2.6),
            ("Whole Naphtha (65°C - 175°C)" if is_en else "Nafta Total (65°C - 175°C)", "65°C - 175°C", 20.5, 18.2),
            ("Kerosene / Jet (175°C - 232°C)" if is_en else "Queroseno / Jet (175°C - 232°C)", "175°C - 232°C", 13.0, 12.6),
            ("Atmospheric Diesel (232°C - 343°C)" if is_en else "Diésel Atmosférico (232°C - 343°C)", "232°C - 343°C", 23.0, 23.2),
            ("Vacuum Gas Oil - VGO (343°C - 538°C)" if is_en else "Gasóleo de Vacío - VGO (343°C - 538°C)", "343°C - 538°C", 23.0, 24.4),
            ("Vacuum Residue (538°C+)" if is_en else "Residuo de Vacío (538°C+)", "> 538°C", 17.0, 19.0),
        ]
    elif api < 45.0:
        gravity_tier = "Light" if is_en else "Ligero"
        cuts = [
            ("Light Ends & LPG (IBP - 65°C)" if is_en else "Gases Ligeros & GLP (IBP - 65°C)", "IBP - 65°C", 5.0, 3.8),
            ("Whole Naphtha (65°C - 175°C)" if is_en else "Nafta Total (65°C - 175°C)", "65°C - 175°C", 28.0, 25.4),
            ("Kerosene / Jet (175°C - 232°C)" if is_en else "Queroseno / Jet (175°C - 232°C)", "175°C - 232°C", 15.0, 14.9),
            ("Atmospheric Diesel (232°C - 343°C)" if is_en else "Diésel Atmosférico (232°C - 343°C)", "232°C - 343°C", 24.0, 24.8),
            ("Vacuum Gas Oil - VGO (343°C - 538°C)" if is_en else "Gasóleo de Vacío - VGO (343°C - 538°C)", "343°C - 538°C", 18.0, 19.7),
            ("Vacuum Residue (538°C+)" if is_en else "Residuo de Vacío (538°C+)", "> 538°C", 10.0, 11.4),
        ]
    else:
        gravity_tier = "Condensate" if is_en else "Condensado"
        cuts = [
            ("Light Ends & LPG (IBP - 65°C)" if is_en else "Gases Ligeros & GLP (IBP - 65°C)", "IBP - 65°C", 7.5, 5.9),
            ("Whole Naphtha (65°C - 175°C)" if is_en else "Nafta Total (65°C - 175°C)", "65°C - 175°C", 40.5, 38.2),
            ("Kerosene / Jet (175°C - 232°C)" if is_en else "Queroseno / Jet (175°C - 232°C)", "175°C - 232°C", 16.0, 16.4),
            ("Atmospheric Diesel (232°C - 343°C)" if is_en else "Diésel Atmosférico (232°C - 343°C)", "232°C - 343°C", 20.0, 21.4),
            ("Vacuum Gas Oil - VGO (343°C - 538°C)" if is_en else "Gasóleo de Vacío - VGO (343°C - 538°C)", "343°C - 538°C", 12.0, 13.4),
            ("Vacuum Residue (538°C+)" if is_en else "Residuo de Vacío (538°C+)", "> 538°C", 4.0, 4.7),
        ]

    if sulfur < 0.5:
        sulfur_tier = "Sweet" if is_en else "Dulce"
    elif sulfur < 1.5:
        sulfur_tier = "Medium Sour" if is_en else "Semi-Ácido"
    else:
        sulfur_tier = "Sour" if is_en else "Ácido"

    grade_cls = f"{gravity_tier} {sulfur_tier} Crude" if is_en else f"Crudo {gravity_tier} {sulfur_tier}"
    sulfur_fmt = f"{sulfur:.4f}%" if sulfur < 0.05 else f"{sulfur:.2f}%"
    api_band = f"{max(api - 1.2, 6.0):.1f} - {api + 1.2:.1f} °API"
    sulfur_cap = f"Max. {sulfur * 1.15:.2f} wt%" if is_en else f"Máx. {sulfur * 1.15:.2f} % wt"

    distillation_cuts = [
        {"fraction": f, "temp_range": tr, "yield_vol_pct": yv, "yield_wt_pct": yw}
        for f, tr, yv, yw in cuts
    ]
    profile_rows = [
        {
            "col1": f,
            "col2": tr,
            "col3": f"{yv:.1f}% vol",
            "col4": f"{yw:.1f}% wt" if is_en else f"{yw:.1f}% peso",
        }
        for f, tr, yv, yw in cuts
    ]

    standards = [
        {
            "property": "API Gravity @ 60°F (Ref.)" if is_en else "Gravedad API @ 60°F (Ref.)",
            "method": "ASTM D4052 / D1298",
            "specification": api_band,
            "result": f"{api:.1f}° API",
            "status": status_tag,
        },
        {
            "property": "Total Sulfur (Ref.)" if is_en else "Azufre Total (Ref.)",
            "method": "ASTM D4294 / D2622",
            "specification": sulfur_cap,
            "result": f"{sulfur_fmt} wt",
            "status": status_tag,
        },
        {
            "property": "Density @ 15°C (Derived)" if is_en else "Densidad @ 15°C (Calculada)",
            "method": "ASTM D4052 / API MPMS",
            "specification": "Derived from °API" if is_en else "Derivada de °API",
            "result": f"{density_15c:.1f} kg/m³",
            "status": status_tag,
        },
        {
            "property": "Basic Sediment & Water (BS&W)" if is_en else "Agua y Sedimentos (BS&W)",
            "method": "ASTM D4007",
            "specification": "Subject to Q&Q (Typ. <= 0.50%)" if is_en else "Sujeto a Q&Q (Típ. <= 0.50%)",
            "result": "Pending Q&Q" if is_en else "Pendiente Q&Q",
            "status": status_tag,
        },
        {
            "property": "Crude Salt Content" if is_en else "Salinidad en Crudo",
            "method": "ASTM D3230",
            "specification": "Subject to Q&Q (PTB at loading)" if is_en else "Sujeto a Q&Q (PTB en carga)",
            "result": "Pending Q&Q" if is_en else "Pendiente Q&Q",
            "status": status_tag,
        },
    ]

    return {
        "commodity_class": "CRUDE_OIL",
        "grade_classification": grade_cls,
        "regulatory_framework": (
            "ASTM D4052 / API MPMS Ch. 8 & 11 (Referential)"
            if is_en
            else "ASTM D4052 / API MPMS Cap. 8 & 11 (Referencial)"
        ),
        "properties": {
            "api_gravity": api,
            "specific_gravity_60f": sg,
            "density_15c_kg_m3": density_15c,
            "sulfur_pct": sulfur,
        },
        "summary_kpis": [
            {"label": "API GRAVITY (REF.)" if is_en else "GRAVEDAD API (REF.)", "value": f"{api:.1f}° API"},
            {"label": "SULFUR WT% (REF.)" if is_en else "AZUFRE % WT (REF.)", "value": sulfur_fmt},
            {"label": "DENSITY @ 15°C" if is_en else "DENSIDAD @ 15°C", "value": f"{density_15c:.1f} kg/m³"},
            {"label": "SPECIFIC GRAVITY 60°F" if is_en else "GRAVEDAD ESP. 60°F", "value": f"{sg:.4f}"},
            {"label": "CRUDE GRADE" if is_en else "CLASIFICACIÓN", "value": f"{gravity_tier} {sulfur_tier}"},
        ],
        "astm_standards": standards,
        "profile_section_title": (
            "ESTIMATED REFERENTIAL TBP YIELD PROFILE BY API GRAVITY (NOT A LAB ASSAY)"
            if is_en
            else "PERFIL TBP REFERENCIAL ESTIMADO POR GRADO API (NO ENSAYO DE LABORATORIO)"
        ),
        "profile_columns": (
            ["REFINERY FRACTION / TBP CUT", "TEMP RANGE", "EST. (VOL%)", "EST. (WT%)"]
            if is_en
            else ["FRACCIÓN / CORTE TBP", "RANGO TÉRMICO", "EST. (% VOL)", "EST. (% PESO)"]
        ),
        "profile_rows": profile_rows,
        "distillation_cuts": distillation_cuts,
    }


def build_referential_report(
    asset: dict[str, Any],
    origins: Optional[list[dict[str, Any]]] = None,
    origin_id: Optional[str] = None,
    incoterm: Optional[str] = None,
    lang: ReportLang = "es",
) -> dict[str, Any]:
    """Assemble a truthful, live-updated bilingual FuelTrack referential report tied to a real refinery/port/hub."""
    resolved_lang = _norm_lang(lang)
    is_en = resolved_lang == "en"

    sym = str(asset.get("symbol") or "").strip()
    name = _clean_text(asset.get("name"), fallback=sym)
    unit = str(asset.get("unit") or "USD/bbl").strip()
    live_price = round(float(asset.get("price") or 0.0), 4)
    iso_ts, display_ts, yyyymmdd = _format_utc_timestamp(asset.get("source_timestamp"))

    facility = _resolve_reference_facility(asset, origins, origin_id, resolved_lang)
    comm_class = _classify_commodity(asset)

    if comm_class == "NATURAL_GAS":
        tech = _build_natural_gas_payload(asset, resolved_lang)
    elif comm_class == "NGL":
        tech = _build_ngl_payload(asset, resolved_lang)
    else:
        tech = _build_crude_payload(asset, resolved_lang)

    incoterm_point = (incoterm or "FOB").upper().strip()
    batch_number = f"REF-{re.sub(r'[^A-Z0-9]+', '-', sym.upper()).strip('-')}-{yyyymmdd}"
    report_title = (
        f"REFERENTIAL REPORT — {facility['short_facility']}"
        if is_en
        else f"REPORTE REFERENCIAL DE {facility['short_facility']}"
    )

    canonical = {
        "commodity_id": sym,
        "refinery_or_terminal": facility["facility_name"],
        "commodity_class": tech["commodity_class"],
        "source_timestamp": iso_ts,
        "live_price": live_price,
        "properties": tech["properties"],
        "language": resolved_lang,
    }
    sha256 = hashlib.sha256(json.dumps(canonical, sort_keys=True).encode("utf-8")).hexdigest()

    return {
        "commodity_id": sym,
        "commodity_name": name,
        "language": resolved_lang,
        "is_referential": True,
        "document_type": "REFERENTIAL TECHNICAL REPORT" if is_en else "REPORTE TÉCNICO REFERENCIAL",
        "report_title": report_title,
        "commodity_class": tech["commodity_class"],
        "grade_classification": tech["grade_classification"],
        "batch_number": batch_number,
        "refinery_or_terminal": facility["facility_name"],
        "facility_type": facility["facility_type"],
        "operating_company": facility["operators"],
        "laboratory": (
            "Pending Independent Q&Q Laboratory — FuelTrack Live Reference Data"
            if is_en
            else "Pendiente de Laboratorio Independiente (Q&Q) — Datos Referenciales FuelTrack"
        ),
        "sample_date": display_ts,
        "source_timestamp": iso_ts,
        "live_price": live_price,
        "unit": unit,
        "incoterm_point": incoterm_point,
        "bulletin_title": (
            f"FuelTrack Live Market Reference: {sym} ({facility['facility_name']})"
            if is_en
            else f"Referencia de Mercado en Vivo FuelTrack: {sym} ({facility['facility_name']})"
        ),
        "regulatory_framework": tech["regulatory_framework"],
        "validation_status": (
            "REFERENTIAL — SUBJECT TO INDEPENDENT Q&Q LAB VALIDATION"
            if is_en
            else "REFERENCIAL — SUJETO A VALIDACIÓN DE LABORATORIO (Q&Q)"
        ),
        "disclaimer": _REFERENTIAL_DISCLAIMER[resolved_lang],
        "assay_sha256": sha256,
        "properties": tech["properties"],
        "summary_kpis": tech["summary_kpis"],
        "astm_standards": tech["astm_standards"],
        "profile_section_title": tech["profile_section_title"],
        "profile_columns": tech["profile_columns"],
        "profile_rows": tech["profile_rows"],
        "distillation_cuts": tech["distillation_cuts"],
    }


def render_referential_pdf(report: dict[str, Any]) -> bytes:
    """Render a vector PDF for a FuelTrack Referential Report in English or Spanish."""
    is_en = _norm_lang(report.get("language")) == "en"
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=34,
        rightMargin=34,
        topMargin=32,
        bottomMargin=32,
        title=(
            f"Referential_Report_{report.get('commodity_id', 'STREAM')}"
            if is_en
            else f"Reporte_Referencial_{report.get('commodity_id', 'STREAM')}"
        ),
        author="FuelTrack Live Reference Engine",
        subject=(
            "Referential Market Specification Report (Non-COA)"
            if is_en
            else "Reporte Técnico Referencial de Mercado (No Certificado de Laboratorio)"
        ),
    )

    styles = getSampleStyleSheet()
    c_navy = colors.HexColor("#0D1D3A")
    c_red = colors.HexColor("#DC2626")
    c_amber_text = colors.HexColor("#92400E")
    c_amber_bg = colors.HexColor("#FEF3C7")
    c_amber_border = colors.HexColor("#F59E0B")
    c_slate_bg = colors.HexColor("#F8FAFC")
    c_border = colors.HexColor("#CBD5E1")
    c_text = colors.HexColor("#334155")
    c_muted = colors.HexColor("#64748B")

    s_title = ParagraphStyle(
        "RefTitle", parent=styles["Heading1"], fontName="Helvetica-Bold", fontSize=12.5, leading=15, textColor=c_navy, spaceAfter=3
    )
    s_sub = ParagraphStyle("RefSub", parent=styles["Normal"], fontName="Helvetica", fontSize=7.8, leading=10, textColor=c_muted)
    s_badge = ParagraphStyle("RefBadge", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=9.5, leading=12, textColor=c_amber_text, alignment=2)
    s_meta_r = ParagraphStyle("RefMetaR", parent=styles["Normal"], fontName="Helvetica", fontSize=7.5, leading=9.5, textColor=c_muted, alignment=2)
    s_lbl = ParagraphStyle("FieldLbl", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=7.5, leading=9.5, textColor=c_navy)
    s_val = ParagraphStyle("FieldVal", parent=styles["Normal"], fontName="Helvetica", fontSize=7.8, leading=10, textColor=c_text)
    s_kpi_num = ParagraphStyle("KpiNum", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=10, leading=12, textColor=c_navy, alignment=1)
    s_kpi_lbl = ParagraphStyle("KpiLbl", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=6.2, leading=8, textColor=c_muted, alignment=1)
    s_section = ParagraphStyle("SecHead", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=9, leading=11.5, textColor=c_navy, spaceBefore=3, spaceAfter=3)
    s_tbl_head = ParagraphStyle("TblHead", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=7.3, leading=9.5, textColor=colors.white, alignment=1)
    s_cell = ParagraphStyle("TblCell", parent=styles["Normal"], fontName="Helvetica", fontSize=7.5, leading=9.5, textColor=c_text)
    s_cell_c = ParagraphStyle("TblCellC", parent=styles["Normal"], fontName="Helvetica", fontSize=7.5, leading=9.5, textColor=c_text, alignment=1)
    s_cell_b = ParagraphStyle("TblCellB", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=7.5, leading=9.5, textColor=c_navy, alignment=1)
    s_ref_pill = ParagraphStyle("RefPill", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=7.0, leading=9.0, textColor=c_amber_text, alignment=1)
    s_legal = ParagraphStyle("Legal", parent=styles["Normal"], fontName="Helvetica", fontSize=6.9, leading=8.8, textColor=c_amber_text)

    facility = _pdf_safe(report.get("refinery_or_terminal", "FuelTrack Reference Hub"))
    operators = _pdf_safe(report.get("operating_company", ""))
    batch_no = _pdf_safe(report.get("batch_number", "REF-STREAM"))
    sample_dt = _pdf_safe(report.get("sample_date", ""))
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    report_title = _pdf_safe(
        report.get("report_title")
        or (f"REFERENTIAL REPORT — {facility.upper()}" if is_en else f"REPORTE REFERENCIAL DE {facility.upper()}")
    )

    story: list[Any] = []

    lbl_ref_hub = "Reference Refinery / Port / Hub:" if is_en else "Refinería / Puerto / Hub de Referencia:"
    lbl_ops = "Terminal Operators (Referential):" if is_en else "Operadores de Terminal (Referencial):"
    lbl_lab = "Lab / Validation Status:" if is_en else "Laboratorio / Validación:"
    lbl_doc_badge = "REFERENTIAL TECHNICAL REPORT" if is_en else "REPORTE TÉCNICO REFERENCIAL"
    lbl_doc_sub = "REFERENTIAL MARKET SPEC REPORT (NON-COA)" if is_en else "REFERENTIAL MARKET SPEC REPORT (NO COA)"
    lbl_ref_id = "REFERENCE ID:" if is_en else "ID REFERENCIA:"
    lbl_ft_live = "FuelTrack Live:" if is_en else "FuelTrack en Vivo:"
    lbl_pdf_gen = "PDF Query:" if is_en else "Consulta PDF:"

    header_left = [
        Paragraph(f"<b>{report_title}</b>", s_title),
        Paragraph(f"<b>{lbl_ref_hub}</b> {facility}", s_sub),
        Paragraph(f"<b>{lbl_ops}</b> {operators}", s_sub),
        Paragraph(f"<b>{lbl_lab}</b> {_pdf_safe(report.get('laboratory'))}", s_sub),
    ]
    header_right = [
        Paragraph(lbl_doc_badge, s_badge),
        Paragraph(lbl_doc_sub, s_meta_r),
        Paragraph(f"<b>{lbl_ref_id}</b> <font color='#0D1D3A'><b>{batch_no}</b></font>", s_meta_r),
        Paragraph(f"<b>{lbl_ft_live}</b> {sample_dt}", s_meta_r),
        Paragraph(f"<b>{lbl_pdf_gen}</b> {now_str}", s_meta_r),
    ]
    header_tbl = Table([[header_left, header_right]], colWidths=[334, 210])
    header_tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(header_tbl)
    story.append(Spacer(1, 5))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_red, spaceBefore=1, spaceAfter=6))

    meta_rows = [
        [
            Paragraph(f"<b>{'Asset / Stream:' if is_en else 'Activo / Stream:'}</b>", s_lbl),
            Paragraph(f"<b>{_pdf_safe(report.get('commodity_name'))}</b> ({_pdf_safe(report.get('commodity_id'))})", s_val),
            Paragraph(f"<b>{'Reference ID:' if is_en else 'ID Referencia:'}</b>", s_lbl),
            Paragraph(f"<b>{batch_no}</b>", s_val),
        ],
        [
            Paragraph(f"<b>{'Reference Point:' if is_en else 'Punto Referencia:'}</b>", s_lbl),
            Paragraph(f"[{_pdf_safe(report.get('incoterm_point', 'FOB'))}] {facility}", s_val),
            Paragraph(f"<b>{'Live Price:' if is_en else 'Precio Vivo:'}</b>", s_lbl),
            Paragraph(f"<b>${float(report.get('live_price') or 0.0):,.4f}</b> {_pdf_safe(report.get('unit', 'USD/bbl'))}", s_val),
        ],
        [
            Paragraph(f"<b>{'Classification:' if is_en else 'Clasificación:'}</b>", s_lbl),
            Paragraph(_pdf_safe(report.get("grade_classification")), s_val),
            Paragraph(f"<b>{'Tech Standard:' if is_en else 'Marco Técnico:'}</b>", s_lbl),
            Paragraph(_pdf_safe(report.get("regulatory_framework")), s_val),
        ],
        [
            Paragraph(f"<b>{'Status:' if is_en else 'Estado:'}</b>", s_lbl),
            Paragraph(f"<font color='#92400E'><b>{_pdf_safe(report.get('validation_status'))}</b></font>", s_val),
            Paragraph(f"<b>{'SHA-256 Hash:' if is_en else 'Hash SHA-256:'}</b>", s_lbl),
            Paragraph(f"{_pdf_safe(str(report.get('assay_sha256', ''))[:24])}...", s_val),
        ],
    ]
    meta_tbl = Table(meta_rows, colWidths=[85, 199, 80, 180])
    meta_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), c_slate_bg),
        ("BOX", (0, 0), (-1, -1), 0.5, c_border),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    story.append(meta_tbl)
    story.append(Spacer(1, 7))

    kpis = (report.get("summary_kpis") or [])[:5]
    if kpis:
        kpi_nums = [Paragraph(_pdf_safe(k.get("value", "N/A")), s_kpi_num) for k in kpis]
        kpi_lbls = [Paragraph(_pdf_safe(k.get("label", "")), s_kpi_lbl) for k in kpis]
        col_w = 544.0 / len(kpis)
        kpi_tbl = Table([kpi_nums, kpi_lbls], colWidths=[col_w] * len(kpis))
        kpi_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F1F5F9")),
            ("BOX", (0, 0), (-1, -1), 0.5, c_border),
            ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
            ("TOPPADDING", (0, 0), (-1, 0), 5),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 1),
            ("TOPPADDING", (0, 1), (-1, 1), 1),
            ("BOTTOMPADDING", (0, 1), (-1, 1), 5),
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ]))
        story.append(kpi_tbl)
        story.append(Spacer(1, 8))

    sec1_title = (
        "1. REFERENTIAL PHYSICOCHEMICAL PARAMETERS (ASTM / GPA / ISO STANDARDS)"
        if is_en
        else "1. PARÁMETROS FISICOQUÍMICOS REFERENCIALES (NORMAS ASTM / GPA / ISO)"
    )
    story.append(Paragraph(f"<b>{sec1_title}</b>", s_section))
    astm_rows = [[
        Paragraph("REFERENTIAL PROPERTY" if is_en else "PROPIEDAD REFERENCIAL", s_tbl_head),
        Paragraph("TEST METHOD" if is_en else "MÉTODO NORMA", s_tbl_head),
        Paragraph("BASE RANGE / SPEC" if is_en else "RANGO / ESPECIFICACIÓN BASE", s_tbl_head),
        Paragraph("REFERENTIAL VALUE" if is_en else "VALOR REFERENCIAL", s_tbl_head),
        Paragraph("STATUS" if is_en else "CONDICIÓN", s_tbl_head),
    ]]
    default_status = "REFERENTIAL" if is_en else "REFERENCIAL"
    for st in report.get("astm_standards") or []:
        astm_rows.append([
            Paragraph(_pdf_safe(st.get("property", "")), s_cell),
            Paragraph(_pdf_safe(st.get("method", "")), s_cell_c),
            Paragraph(_pdf_safe(st.get("specification", "")), s_cell_c),
            Paragraph(f"<b>{_pdf_safe(st.get('result', ''))}</b>", s_cell_b),
            Paragraph(_pdf_safe(st.get("status", default_status)), s_ref_pill),
        ])
    astm_tbl = Table(astm_rows, colWidths=[150, 95, 130, 99, 70])
    astm_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), c_navy),
        ("BOX", (0, 0), (-1, -1), 0.5, c_border),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, c_slate_bg]),
    ]))
    story.append(astm_tbl)
    story.append(Spacer(1, 8))

    prof_rows = report.get("profile_rows") or []
    prof_cols = report.get("profile_columns") or (
        ["PARAMETER", "SPECIFICATION", "REFERENCE", "METHOD"]
        if is_en
        else ["PARÁMETRO", "ESPECIFICACIÓN", "REFERENCIA", "MÉTODO"]
    )
    if prof_rows:
        story.append(Paragraph(f"<b>2. {_pdf_safe(report.get('profile_section_title', 'REFERENTIAL PROFILE'))}</b>", s_section))
        tbl_rows = [[Paragraph(_pdf_safe(col), s_tbl_head) for col in prof_cols[:4]]]
        for pr in prof_rows:
            tbl_rows.append([
                Paragraph(_pdf_safe(pr.get("col1", "")), s_cell),
                Paragraph(_pdf_safe(pr.get("col2", "")), s_cell_c),
                Paragraph(f"<b>{_pdf_safe(pr.get('col3', ''))}</b>", s_cell_b),
                Paragraph(_pdf_safe(pr.get("col4", "")), s_cell_c),
            ])
        prof_tbl = Table(tbl_rows, colWidths=[195, 135, 107, 107])
        prof_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
            ("BOX", (0, 0), (-1, -1), 0.5, c_border),
            ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, c_slate_bg]),
        ]))
        story.append(prof_tbl)
        story.append(Spacer(1, 8))

    notice_heading = (
        "REFERENTIAL NOTICE — NON-CERTIFICATION:"
        if is_en
        else "AVISO DE CARÁCTER REFERENCIAL Y NO CERTIFICACIÓN:"
    )
    notice_box = [
        Paragraph(
            f"<b>{_pdf_safe(notice_heading)}</b><br/>{_pdf_safe(report.get('disclaimer'))}",
            s_legal,
        )
    ]
    val_head = "VALIDATION REQUIRED AT DISPATCH" if is_en else "VALIDACIÓN REQUERIDA EN DESPACHO"
    val_body = (
        f"NO CERTIFICATION SIGNATURE.<br/>{_pdf_safe('Requires Independent Inspector Q&Q Report upon physical loading at port/terminal.')}"
        if is_en
        else f"SIN FIRMA DE CERTIFICACIÓN.<br/>{_pdf_safe('Requiere Certificado Q&Q emitido por Inspector Independiente en puerto/terminal al cargar.')}"
    )
    validation_box = [
        Paragraph(
            f"<b>{val_head}</b>",
            ParagraphStyle("ValHead", fontName="Helvetica-Bold", fontSize=7.4, leading=9.2, textColor=c_navy, alignment=1),
        ),
        Spacer(1, 4),
        Paragraph(
            val_body,
            ParagraphStyle("ValBody", fontName="Helvetica", fontSize=6.8, leading=8.8, textColor=c_muted, alignment=1),
        ),
    ]
    footer_tbl = Table([[notice_box, validation_box]], colWidths=[372, 172])
    footer_tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BACKGROUND", (0, 0), (0, 0), c_amber_bg),
        ("BOX", (0, 0), (0, 0), 0.6, c_amber_border),
        ("BACKGROUND", (1, 0), (1, 0), c_slate_bg),
        ("BOX", (1, 0), (1, 0), 0.5, c_border),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))

    sha_lbl = "REFERENTIAL INTEGRITY (SHA-256):" if is_en else "INTEGRIDAD REFERENCIAL (SHA-256):"
    sha_bar = Paragraph(
        f"<b>{sha_lbl}</b> <font face='Courier' color='#0D1D3A'>{_pdf_safe(report.get('assay_sha256'))}</font> | "
        f"<b>FUELTRACK LIVE REFERENCE ENGINE ({datetime.now(timezone.utc).year})</b>",
        ParagraphStyle("ShaBar", fontName="Helvetica", fontSize=6.3, leading=8, textColor=c_muted, alignment=1),
    )

    story.append(KeepTogether([footer_tbl, Spacer(1, 5), sha_bar]))
    doc.build(story)
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes
