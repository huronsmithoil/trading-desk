import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Anchor,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Droplets,
  ExternalLink,
  FileCheck2,
  FileDown,
  FileText,
  FlaskConical,
  Info,
  Layers,
  Lock,
  MapPin,
  Search,
  Send,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import InteractiveFreightMap, { MapDestinationSelection } from "./InteractiveFreightMap";
import HsoLoadingOverlay from "../ui/HsoLoadingOverlay";
import { extractApiError } from "../../services/httpClient";
import {
  AssayDatasheet,
  IncotermFullQuoteResponse,
  IncotermLotTier,
  IncotermMetadataNode,
  IncotermOriginFacility,
  IncotermRule,
  IncotermTransportMode,
  MarketItem,
  QuoteIncoterm,
  calculateIncotermFullQuote,
  fetchAssayDatasheet,
  fetchIncotermMetadata,
  fetchIncotermOrigins,
  formatMarketPrice,
  getAssayPdfUrl,
  submitFuelTrackQuoteToOdoo,
} from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";

interface PhysicalIncotermFlowProps {
  asset: MarketItem;
  onSwitchToPapers: () => void;
}

const QUICK_INCOTERMS: Array<{ code: IncotermRule; labelEs: string; labelEn: string }> = [
  { code: "FOB", labelEs: "FOB · Puerto Carga", labelEn: "FOB · Load Port" },
  { code: "EXW", labelEs: "EXW · Boca de Pozo", labelEn: "EXW · Wellhead" },
  { code: "FCA", labelEs: "FCA · Hub Oleoducto", labelEn: "FCA · Pipeline Hub" },
  { code: "CIF", labelEs: "CIF · Puerto Destino", labelEn: "CIF · Dest. Port" },
  { code: "CFR", labelEs: "CFR · Costo y Flete", labelEn: "CFR · Cost & Freight" },
  { code: "DAP", labelEs: "DAP · Entregado Lugar", labelEn: "DAP · Delivered Place" },
  { code: "DDP", labelEs: "DDP · Impuestos Pagos", labelEn: "DDP · Duty Paid" },
  { code: "RACK", labelEs: "RACK · Camión Terminal", labelEn: "RACK · Terminal Truck" },
];

const ALL_INCOTERMS: Array<{
  groupEs: string;
  groupEn: string;
  items: Array<{ value: IncotermRule; labelEs: string; labelEn: string }>;
}> = [
  {
    groupEs: "Reglas Marítimas (Buques Tanque y Barcazas)",
    groupEn: "Maritime Rules (Tankers & Barges)",
    items: [
      { value: "FOB", labelEs: "FOB — Free on Board (A Bordo en Puerto)", labelEn: "FOB — Free on Board (Port Vessel)" },
      { value: "FAS", labelEs: "FAS — Free Alongside Ship (Muelle)", labelEn: "FAS — Free Alongside Ship (Pier)" },
      { value: "CFR", labelEs: "CFR — Cost & Freight (Puerto Destino)", labelEn: "CFR — Cost & Freight (Dest. Port)" },
      { value: "CIF", labelEs: "CIF — Cost, Insurance & Freight (Puerto Destino)", labelEn: "CIF — Cost, Insurance & Freight (Dest. Port)" },
    ],
  },
  {
    groupEs: "Reglas Terrestres y Multimodales (Pozo, Oleoducto, Rack)",
    groupEn: "Inland & Multimodal Rules (Wellhead, Pipeline, Rack)",
    items: [
      { value: "EXW", labelEs: "EXW — Ex Works / Boca de Pozo", labelEn: "EXW — Ex Works / Wellhead" },
      { value: "FCA", labelEs: "FCA — Free Carrier (Inyección Oleoducto)", labelEn: "FCA — Free Carrier (Pipeline Injection)" },
      { value: "RACK", labelEs: "RACK — Brazo de Carga Mayorista", labelEn: "RACK — Wholesale Loading Rack" },
      { value: "CPT", labelEs: "CPT — Carriage Paid To", labelEn: "CPT — Carriage Paid To" },
      { value: "CIP", labelEs: "CIP — Carriage & Insurance Paid", labelEn: "CIP — Carriage & Insurance Paid" },
      { value: "DAP", labelEs: "DAP — Delivered at Place (Ex-Tax)", labelEn: "DAP — Delivered at Place (Ex-Tax)" },
      { value: "DDP", labelEs: "DDP — Delivered Duty Paid (Inc-Tax)", labelEn: "DDP — Delivered Duty Paid (Inc-Tax)" },
    ],
  },
];

const TRANSPORT_OPTIONS: Array<{ value: IncotermTransportMode; labelEs: string; labelEn: string }> = [
  { value: "auto", labelEs: "Selección Inteligente FuelTrack", labelEn: "FuelTrack Smart Selection" },
  { value: "pipeline", labelEs: "Oleoducto Regulado (Pipeline)", labelEn: "Regulated Pipeline" },
  { value: "ocean_tanker", labelEs: "Buque Tanque Marítimo (Aframax/VLCC)", labelEn: "Ocean Tanker (Aframax/VLCC)" },
  { value: "marine_barge", labelEs: "Barcaza Costera / Fluvial", labelEn: "Coastal / Inland Barge" },
  { value: "truck", labelEs: "Camión Cisterna (DOT 406)", labelEn: "Tank Truck (DOT 406)" },
];

const LOT_TIERS: Array<{ value: IncotermLotTier; labelEs: string; labelEn: string; qty: number }> = [
  { value: "truck_tanker", labelEs: "Camión Cisterna (200 bbl)", labelEn: "Tank Truck (200 bbl)", qty: 200 },
  { value: "jobber_fleet", labelEs: "Flota Distribuidor (1,000 bbl)", labelEn: "Jobber Fleet (1,000 bbl)", qty: 1000 },
  { value: "pipeline_batch", labelEs: "Lote Oleoducto (10,000 bbl)", labelEn: "Pipeline Batch (10,000 bbl)", qty: 10000 },
  { value: "barge_convoy", labelEs: "Convoy Barcaza (30,000 bbl)", labelEn: "Barge Convoy (30,000 bbl)", qty: 30000 },
  { value: "marine_cargo", labelEs: "Cargamento Buque MR (50,000 bbl)", labelEn: "MR Vessel Cargo (50,000 bbl)", qty: 50000 },
  { value: "vlcc_cargo", labelEs: "Supertanquero VLCC (2,000,000 bbl)", labelEn: "VLCC Supertanker (2,000,000 bbl)", qty: 2000000 },
];

const QUICK_DEST_CHIPS: string[] = [
  "Houston, Texas, USA",
  "Miami, Florida, USA",
  "Rotterdam, Netherlands",
  "Cartagena, Colombia",
  "Monterrey, Nuevo León, México",
  "Madrid, España",
  "Qingdao, China",
];

function getFacilityNature(
  fac: IncotermOriginFacility,
  isEn = false
): {
  code: string;
  tag: string;
  badgeClass: string;
} {
  const s = `${fac.facility_type || ""} ${fac.name || ""}`.toUpperCase();
  if (s.includes("EXW") || s.includes("POZO") || s.includes("WELLHEAD") || s.includes("CUENCA")) {
    return {
      code: "EXW",
      tag: isEn ? "EXW WELLHEAD" : "EXW BOCA DE POZO",
      badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/35",
    };
  }
  if (s.includes("FCA") || s.includes("OLEODUCTO") || s.includes("PIPELINE") || s.includes("INJECTION")) {
    return {
      code: "FCA",
      tag: isEn ? "FCA PIPELINE" : "FCA OLEODUCTO",
      badgeClass: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/35",
    };
  }
  if (s.includes("RACK") || s.includes("CISTERNA")) {
    return {
      code: "RACK",
      tag: "FOB / RACK TERMINAL",
      badgeClass: "bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/35",
    };
  }
  return {
    code: "FOB",
    tag: isEn ? "FOB PORT / PIER" : "FOB PUERTO / MUELLE",
    badgeClass: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/35",
  };
}

function getIncotermRuleHelp(rule: IncotermRule, isEn = false): string {
  switch (rule) {
    case "EXW":
      return isEn
        ? "Wellheads, gathering batteries, and basin tanks will appear for this state."
        : "Se mostrarán bocas de pozo, baterías de recolección y tanques de cuenca para este estado.";
    case "FCA":
      return isEn
        ? "Pipeline injection terminals and custody headers will appear for this state."
        : "Se mostrarán terminales de inyección a oleoducto y cabezales de almacenamiento para este estado.";
    case "DAP":
    case "DDP":
    case "RACK":
      return isEn
        ? "Wholesale loading racks and inland terminals will appear for this state."
        : "Se mostrarán brazos de carga mayorista (rack) y terminales terrestres para este estado.";
    default:
      return isEn
        ? "Marine loading piers, deepwater terminals, and coastal ports will appear for this state."
        : "Se mostrarán muelles de carga marítima, terminales de aguas profundas y puertos costeros para este estado.";
  }
}

function facilitySupportsIncoterm(fac: IncotermOriginFacility, rule: IncotermRule): boolean {
  if (Array.isArray(fac.supported_incoterms) && fac.supported_incoterms.length > 0) {
    return fac.supported_incoterms.includes(rule.toUpperCase());
  }
  const nat = getFacilityNature(fac).code;
  if (nat === rule) return true;
  if (nat === "FOB" && ["FAS", "CFR", "CIF"].includes(rule)) return true;
  if (nat === "EXW" && ["FCA", "DAP", "DDP"].includes(rule)) return true;
  if (nat === "FCA" && ["CPT", "CIP", "DAP", "DDP"].includes(rule)) return true;
  if (nat === "RACK" && ["FCA", "DAP", "DDP", "CPT", "CIP"].includes(rule)) return true;
  return false;
}

const PhysicalIncotermFlow: React.FC<PhysicalIncotermFlowProps> = ({ asset, onSwitchToPapers }) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isUiEn = lang === "en";

  // Progressive 4-Step Wizard State (Results hidden until Step 4 is explicitly confirmed!)
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4>(1);
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [isQuoteUnlocked, setIsQuoteUnlocked] = useState(false);

  // Bilingual Referential Report State (auto-follows active page language ES/EN with manual override)
  const [reportLang, setReportLang] = useState<"es" | "en">(lang);
  const [assayData, setAssayData] = useState<AssayDatasheet | null>(null);
  const [assayLoading, setAssayLoading] = useState(false);
  const [assayModalOpen, setAssayModalOpen] = useState(false);
  const [assayTab, setAssayTab] = useState<"pdf" | "data">("pdf");

  useEffect(() => {
    setReportLang(lang);
  }, [lang]);

  // Step 2: Incoterm + Producing State + Origin Facility (State starts empty per ArgusFK_2 flow!)
  const [incoterm, setIncoterm] = useState<IncotermRule>("FOB");
  const [origins, setOrigins] = useState<IncotermOriginFacility[]>([]);
  const [loadingOrigins, setLoadingOrigins] = useState(false);
  const [selectedState, setSelectedState] = useState("");
  const [selectedOriginId, setSelectedOriginId] = useState<string>("");

  // Step 3: Global Destination (196 Ports/Countries) + Transport + Lot
  const [metadataNodes, setMetadataNodes] = useState<IncotermMetadataNode[]>([]);
  const [zoneFilter, setZoneFilter] = useState("");
  const [zoneId, setZoneId] = useState("HOUSTON_USGC");
  const [customDestination, setCustomDestination] = useState("");
  const [transportMode, setTransportMode] = useState<IncotermTransportMode>("auto");
  const [lotTier, setLotTier] = useState<IncotermLotTier>("truck_tanker");
  const [quantity, setQuantity] = useState(asset.unit.toLowerCase().includes("gal") ? "8400" : "200");

  // Execution + Branded Loading Animation state
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState(0);
  const [quoteError, setQuoteError] = useState("");
  const [quoteResult, setQuoteResult] = useState<IncotermFullQuoteResponse | null>(null);

  // Load 196 global ports/hubs once
  useEffect(() => {
    let active = true;
    fetchIncotermMetadata()
      .then((nodes) => {
        if (!active || !nodes.length) return;
        setMetadataNodes(nodes);
        if (!nodes.some((n) => n.id === zoneId)) {
          setZoneId(nodes[0].id);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [zoneId]);

  // Reset to Step 1 Locked Preview when switching commodity + load Official Origins & Read-Only Assay Report
  useEffect(() => {
    setActiveStep(1);
    setShowAllSteps(false);
    setIsQuoteUnlocked(false);
    setQuoteResult(null);
    setQuoteError("");
    setSelectedState("");
    setSelectedOriginId("");
    setQuantity(asset.unit.toLowerCase().includes("gal") ? "8400" : "200");

    if (!asset.is_physical_eligible) return;

    let active = true;
    setLoadingOrigins(true);
    fetchIncotermOrigins(asset.symbol)
      .then((rows) => {
        if (active) setOrigins(rows);
      })
      .catch(() => {
        if (active) setOrigins([]);
      })
      .finally(() => {
        if (active) setLoadingOrigins(false);
      });

    return () => {
      active = false;
    };
  }, [asset.symbol, asset.is_physical_eligible, asset.unit]);

  // Re-fetch referential datasheet when symbol, origin facility, incoterm, or report language changes
  useEffect(() => {
    if (!asset.is_physical_eligible) return;
    let active = true;
    setAssayLoading(true);
    fetchAssayDatasheet({
      symbol: asset.symbol,
      origin_id: selectedOriginId || undefined,
      incoterm,
      lang: reportLang,
    })
      .then((ds) => {
        if (active) setAssayData(ds);
      })
      .catch(() => {
        if (active) setAssayData(null);
      })
      .finally(() => {
        if (active) setAssayLoading(false);
      });
    return () => {
      active = false;
    };
  }, [asset.symbol, asset.is_physical_eligible, selectedOriginId, incoterm, reportLang]);

  // Extract referential read-only specs dynamically (Gas HHV/CH4, NGL Purity/SG, or Crude API/Sulfur)
  const officialSpecs = useMemo(() => {
    const kpis = assayData?.summary_kpis || [];
    const primaryLabel = kpis[0]?.label || (isUiEn ? "API GRAVITY (REF.)" : "DENSIDAD °API (REF.)");
    const primaryVal =
      kpis[0]?.value ||
      (asset.api_gravity !== null
        ? `${asset.api_gravity}° API`
        : isUiEn
        ? "Per Ref. Report"
        : "Según Reporte Ref.");
    const secondaryLabel = kpis[1]?.label || (isUiEn ? "SULFUR % S (REF.)" : "AZUFRE % S (REF.)");
    const secondaryVal =
      kpis[1]?.value ||
      (asset.sulfur_pct !== null
        ? `${asset.sulfur_pct}% S`
        : isUiEn
        ? "Per Ref. Report"
        : "Según Reporte Ref.");
    return {
      primaryLabel,
      primaryVal,
      secondaryLabel,
      secondaryVal,
      apiText: primaryVal,
      sulfurText: secondaryVal,
      batchNumber: assayData?.batch_number || `REF-${asset.symbol}`,
      facility:
        assayData?.refinery_or_terminal ||
        asset.basin_hub ||
        (isUiEn ? "FuelTrack Reference Hub" : "Hub de Referencia FuelTrack"),
      reportTitle:
        assayData?.report_title ||
        `${isUiEn ? "REFERENTIAL REPORT FOR" : "REPORTE REFERENCIAL DE"} ${(
          asset.basin_hub ||
          asset.name ||
          asset.symbol
        ).toUpperCase()}`,
      lab:
        assayData?.laboratory ||
        (isUiEn ? "FuelTrack Referential — Subject to Q&Q at loading" : "Referencial FuelTrack — Sujeto a Q&Q en carga"),
    };
  }, [asset.api_gravity, asset.sulfur_pct, asset.symbol, asset.basin_hub, asset.name, assayData, isUiEn]);

  // Count strictly compatible facilities per Incoterm rule
  const incotermCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const q of QUICK_INCOTERMS) {
      counts[q.code] = origins.filter((fac) => facilitySupportsIncoterm(fac, q.code)).length;
    }
    for (const g of ALL_INCOTERMS) {
      for (const it of g.items) {
        if (counts[it.value] === undefined) {
          counts[it.value] = origins.filter((fac) => facilitySupportsIncoterm(fac, it.value)).length;
        }
      }
    }
    return counts;
  }, [origins]);

  // Strictly filter origins to ONLY installations that genuinely support the selected Incoterm
  const compatibleOrigins = useMemo(
    () => origins.filter((fac) => facilitySupportsIncoterm(fac, incoterm)),
    [origins, incoterm]
  );

  // Group strictly compatible origins by real producing state/region
  const stateGroups = useMemo(() => {
    const map = new Map<string, IncotermOriginFacility[]>();
    for (const fac of compatibleOrigins) {
      const st = fac.state || "Texas";
      const list = map.get(st) || [];
      list.push(fac);
      map.set(st, list);
    }
    return Array.from(map.entries())
      .map(([state, facilities]) => ({
        state,
        facilities,
        matches: facilities.length,
      }))
      .sort((a, b) => b.facilities.length - a.facilities.length || a.state.localeCompare(b.state));
  }, [compatibleOrigins]);

  // Automatically reconcile selected state & refinery/wellhead whenever Incoterm or origins change
  useEffect(() => {
    if (!stateGroups.length) {
      setSelectedState("");
      setSelectedOriginId("");
      return;
    }
    const existingGroup = stateGroups.find((g) => g.state === selectedState);
    if (!existingGroup) {
      const firstGroup = stateGroups[0];
      setSelectedState(firstGroup.state);
      setSelectedOriginId(firstGroup.facilities[0]?.id || "");
      return;
    }
    if (!existingGroup.facilities.some((f) => f.id === selectedOriginId)) {
      setSelectedOriginId(existingGroup.facilities[0]?.id || "");
    }
  }, [stateGroups, selectedState, selectedOriginId]);

  const activeStateFacilities = useMemo(() => {
    if (!selectedState) return [];
    const grp = stateGroups.find((g) => g.state === selectedState);
    return grp ? grp.facilities : [];
  }, [stateGroups, selectedState]);

  const selectedFacility = useMemo(
    () => compatibleOrigins.find((o) => o.id === selectedOriginId) || null,
    [compatibleOrigins, selectedOriginId]
  );

  const groupedDestinations = useMemo(() => {
    const q = zoneFilter.trim().toLowerCase();
    const filtered = !q
      ? metadataNodes
      : metadataNodes.filter(
          (n) =>
            n.name.toLowerCase().includes(q) ||
            n.country.toLowerCase().includes(q) ||
            n.region.toLowerCase().includes(q) ||
            n.id.toLowerCase().includes(q)
        );
    const groups: Record<string, IncotermMetadataNode[]> = {};
    for (const n of filtered) {
      const reg = n.region || "Global Hubs";
      if (!groups[reg]) groups[reg] = [];
      groups[reg].push(n);
    }
    return groups;
  }, [metadataNodes, zoneFilter]);

  const selectedZoneNode = useMemo(
    () => metadataNodes.find((n) => n.id === zoneId) || null,
    [metadataNodes, zoneId]
  );

  const runCalculation = useCallback(
    async (overrides?: {
      nextIncoterm?: IncotermRule;
      nextZoneId?: string;
      nextDest?: string;
      nextMode?: IncotermTransportMode;
      nextOriginId?: string;
    }) => {
      if (!asset.is_physical_eligible) return;
      const parsedQty = Number(quantity);
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        setQuoteError(isUiEn ? "Enter a valid volume greater than 0." : "Ingresa un volumen válido mayor a 0.");
        return;
      }

      const useInco = overrides?.nextIncoterm ?? incoterm;
      const explicitZoneId = overrides?.nextZoneId;
      const customDestTrim = (overrides?.nextDest ?? customDestination).trim();
      const useCustomFlow = Boolean(overrides?.nextDest || customDestTrim);

      let useZone: string | undefined = explicitZoneId ?? zoneId;
      let nodeForZone = metadataNodes.find((n) => n.id === useZone);

      if (useCustomFlow) {
        if (explicitZoneId && nodeForZone) {
          // Exact node ID passed from map/quick corridor
        } else {
          const destLow = customDestTrim.toLowerCase();
          const primaryToken = destLow.split(",")[0].trim();
          const matchedNode =
            metadataNodes.find(
              (n) =>
                n.name.toLowerCase() === destLow ||
                `${n.country} — ${n.name}`.toLowerCase() === destLow ||
                n.country.toLowerCase() === destLow ||
                n.id.toLowerCase() === destLow
            ) ||
            (primaryToken.length >= 3
              ? metadataNodes.find(
                  (n) =>
                    n.name.toLowerCase().includes(primaryToken) ||
                    n.id.toLowerCase().includes(primaryToken) ||
                    n.country.toLowerCase().includes(primaryToken)
                )
              : undefined);
          if (matchedNode) {
            nodeForZone = matchedNode;
            useZone = matchedNode.id;
          } else {
            nodeForZone = undefined;
            useZone = explicitZoneId && explicitZoneId !== "CUSTOM_DEST" ? explicitZoneId : undefined;
          }
        }
      }

      const useMode = overrides?.nextMode ?? transportMode;
      const useOrig = overrides?.nextOriginId ?? selectedOriginId;
      const useDest =
        customDestTrim || nodeForZone?.name || "Houston Ship Channel (Texas, USGC)";

      setQuoteError("");
      setLoadingQuote(true);
      setLoadingPhase(0);
      const t1 = window.setTimeout(() => setLoadingPhase(1), 260);
      const t2 = window.setTimeout(() => setLoadingPhase(2), 540);

      const startTs = performance.now();
      try {
        const res = await calculateIncotermFullQuote({
          symbol: asset.symbol,
          zone_id: useZone,
          destination: useDest,
          dest_lat: nodeForZone?.lat,
          dest_lon: nodeForZone?.lon,
          incoterm: useInco,
          transport_mode: useMode,
          lot_tier: lotTier,
          quantity: parsedQty,
          preferred_origin_id: useOrig || undefined,
        });

        // Smooth visual cadence so user can read all telemetry steps cleanly
        const elapsed = performance.now() - startTs;
        if (elapsed < 800) {
          await new Promise((resolve) => window.setTimeout(resolve, 800 - elapsed));
        }

        setQuoteResult(res);
        setIsQuoteUnlocked(true);
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
          (isUiEn
            ? "Could not complete FuelTrack Incoterms calculation."
            : "No se pudo completar el cálculo Incoterms FuelTrack.");
        setQuoteError(msg);
      } finally {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        setLoadingQuote(false);
      }
    },
    [
      asset.is_physical_eligible,
      asset.symbol,
      quantity,
      incoterm,
      zoneId,
      transportMode,
      selectedOriginId,
      metadataNodes,
      customDestination,
      lotTier,
    ]
  );

  const openReportModal = async (preferredTab: "pdf" | "data", forcedLang?: "es" | "en") => {
    const targetLang = forcedLang ?? reportLang;
    if (forcedLang) setReportLang(forcedLang);
    setAssayTab(preferredTab);
    setAssayModalOpen(true);
    setAssayLoading(true);
    try {
      const ds = await fetchAssayDatasheet({
        symbol: asset.symbol,
        origin_id: selectedOriginId || undefined,
        incoterm,
        lang: targetLang,
      });
      setAssayData(ds);
    } catch {
      // keep existing or null
    } finally {
      setAssayLoading(false);
    }
  };

  const handleMapSelect = (sel: MapDestinationSelection) => {
    setCustomDestination(sel.destinationName);
    let resolvedZoneId = sel.zoneId;
    const directNode = metadataNodes.find((n) => n.id === sel.zoneId);
    if (directNode) {
      setZoneId(directNode.id);
      resolvedZoneId = directNode.id;
    } else {
      const targetToken = sel.destinationName.split(",")[0].trim().toLowerCase();
      const matchedNode = metadataNodes.find(
        (n) =>
          n.country.toLowerCase() === targetToken ||
          n.name.toLowerCase().includes(targetToken)
      );
      if (matchedNode) {
        setZoneId(matchedNode.id);
        resolvedZoneId = matchedNode.id;
      }
    }
    setTransportMode(sel.suggestedMode);
    runCalculation({
      nextDest: sel.destinationName,
      nextZoneId: resolvedZoneId,
      nextMode: sel.suggestedMode,
    });
  };

  const [submittingOdooQuote, setSubmittingOdooQuote] = useState(false);
  const [odooQuoteRef, setOdooQuoteRef] = useState<string | null>(null);

  const handleSubmitIncotermToOdoo = async () => {
    if (!quoteResult) return;
    setSubmittingOdooQuote(true);
    try {
      const validIncoterms: QuoteIncoterm[] = ["EXW", "FCA", "FOB", "CFR", "CIF", "DAP", "DDP"];
      const safeIncoterm: QuoteIncoterm = validIncoterms.includes(incoterm as QuoteIncoterm)
        ? (incoterm as QuoteIncoterm)
        : "FOB";
      const res = await submitFuelTrackQuoteToOdoo({
        symbol: asset.symbol,
        market_mode: "physical",
        side: "buy",
        quantity: quoteResult.quantity,
        incoterm: safeIncoterm,
        origin_hub:
          quoteResult.quote.origin_refinery_or_basin ||
          quoteResult.quote.origin_node_name ||
          asset.basin_hub ||
          undefined,
        destination:
          customDestination ||
          quoteResult.quote.destination_valuation?.destination?.resolved_name ||
          quoteResult.quote.zone_name ||
          undefined,
        transport_mode: transportMode,
        executed_unit_price: quoteResult.average_estimated_unit_price,
        total_notional_usd: quoteResult.average_estimated_total_usd,
        integrity_hash: quoteResult.integrity_hash,
        notes: `Cotización Física Incoterm ${incoterm} (${transportMode})`,
      });
      setOdooQuoteRef(res.quote_ref);
      toast.success(`Cotización física ${res.quote_ref} registrada en Odoo CRM`);
    } catch (err) {
      toast.error(extractApiError(err, "No se pudo registrar la cotización física en Odoo."));
    } finally {
      setSubmittingOdooQuote(false);
    }
  };

  if (!asset.is_physical_eligible) {
    return (
      <div
        className={`p-8 rounded-2xl border text-center flex flex-col items-center justify-center gap-3 ${
          darkMode ? "bg-gray-800 border-gray-700 text-gray-200" : "bg-white border-[#EAECEF] text-[#0D1D3A]"
        }`}
      >
        <Droplets className="w-10 h-10 text-amber-500" />
        <h3 className="text-lg font-bold">
          {isUiEn ? "Digital-Only Market Instrument (Papers)" : "Activo Exclusivo de Mercado Digital (Papers)"}
        </h3>
        <p className={`text-xs max-w-lg leading-relaxed ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
          {isUiEn ? (
            <>
              Physical Incoterms 2020 flow, refinery assay reports, and freight map selection apply exclusively to
              FuelTrack's 92 physical Oil &amp; Gas streams. Quote <strong>{asset.symbol}</strong> under{" "}
              <strong>Papers</strong>.
            </>
          ) : (
            <>
              El flujo físico de Incoterms 2020, reportes de densidad de refinería y selección en mapa aplica
              exclusivamente a las 92 corrientes Oil &amp; Gas físicas. Cotiza <strong>{asset.symbol}</strong> en la
              pestaña de <strong>Papers</strong>.
            </>
          )}
        </p>
        <button
          type="button"
          onClick={onSwitchToPapers}
          className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
        >
          {isUiEn ? "Go to Papers Quote" : "Ir a Cotización por Papers"}
        </button>
      </div>
    );
  }

  const q = quoteResult?.quote;
  const bd = (q?.breakdown || {}) as Record<string, number | string>;
  const dv = q?.destination_valuation || {};
  const cb = (dv.cost_breakdown_usd_bbl || {}) as Record<string, number>;
  const lg = dv.logistics || {};
  const exTax = dv.delivered_ex_tax || {};
  const incTax = dv.delivered_inc_tax || {};

  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
  const baseVal = num(bd.benchmark_base_usd_bbl);
  const origDiff = num(bd.origin_diff_usd_bbl);
  const pipeVal = num(bd.pipeline_gathering_usd_bbl);
  const dockVal = num(bd.wharfage_handling_usd_bbl);
  const qualVal = num(bd.quality_adjustment_usd_bbl);
  const freightVal = num(bd.freight_transport_usd_bbl ?? bd.marine_freight_usd_bbl ?? cb.freight_transport_usd_bbl);
  const fscVal = num(bd.fuel_surcharge_usd_bbl ?? cb.fuel_surcharge_usd_bbl);
  const termVal = num(bd.destination_terminal_usd_bbl ?? cb.destination_terminal_usd_bbl);
  const insVal = num(bd.cargo_insurance_usd_bbl ?? cb.cargo_insurance_usd_bbl);
  const shrinkVal = num(bd.transit_shrinkage_usd_bbl ?? cb.transit_shrinkage_usd_bbl);
  const discVal = num(bd.wholesale_discount_usd_bbl ?? cb.wholesale_discount_usd_bbl);
  const subExTax = num(bd.subtotal_delivered_ex_tax_bbl ?? cb.subtotal_delivered_ex_tax_bbl ?? bd.total_usd_bbl);
  const taxVal = num(bd.total_taxes_usd_bbl ?? cb.total_taxes_usd_bbl);
  const finalBbl = num(
    bd.final_delivered_total_inc_tax_bbl ?? cb.final_delivered_total_inc_tax_bbl ?? quoteResult?.average_estimated_unit_bbl
  );
  const originSubtotal = baseVal + origDiff + pipeVal + dockVal + qualVal;
  const logisticsAdder = freightVal + fscVal + termVal + insVal + shrinkVal;
  const routeMiles = num(lg.route_distance_miles ?? lg.geodetic_distance_miles ?? 420);
  const routeKm =
    num((lg as Record<string, unknown>).route_distance_km) ||
    Math.round(routeMiles * 1.60934);

  const pdfUrl = getAssayPdfUrl({
    symbol: asset.symbol,
    origin_id: selectedOriginId || undefined,
    incoterm,
    lang: reportLang,
  });
  const pdfDownloadUrlEn = getAssayPdfUrl({
    symbol: asset.symbol,
    origin_id: selectedOriginId || undefined,
    incoterm,
    download: true,
    lang: "en",
  });
  const pdfDownloadUrlEs = getAssayPdfUrl({
    symbol: asset.symbol,
    origin_id: selectedOriginId || undefined,
    incoterm,
    download: true,
    lang: "es",
  });
  const isReportEn = reportLang === "en";

  const resolvedDestText = customDestination.trim() || selectedZoneNode?.name || "Houston Ship Channel, Texas";
  const matchedTransport = TRANSPORT_OPTIONS.find((t) => t.value === transportMode);
  const resolvedModeText = matchedTransport ? (isUiEn ? matchedTransport.labelEn : matchedTransport.labelEs) : transportMode;
  const matchedLot = LOT_TIERS.find((l) => l.value === lotTier);
  const resolvedLotText = matchedLot ? (isUiEn ? matchedLot.labelEn : matchedLot.labelEs) : lotTier;

  return (
    <div className="flex flex-col gap-4 w-full">
      {/* Clean HSO Top Header Strip (No FuelTrack visual styling) */}
      <div
        className={`px-4 py-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
          darkMode
            ? "bg-gray-800 border-gray-700 text-gray-200"
            : "bg-white border-[#EAECEF] text-[#0D1D3A] shadow-[0_4px_16px_rgba(13,29,58,0.03)]"
        }`}
      >
        <div className="flex items-start gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#0D1D3A]/8 dark:bg-red-600/15 text-[#0D1D3A] dark:text-red-400 flex items-center justify-center shrink-0">
            <Info className="w-4 h-4" />
          </div>
          <div>
            {isUiEn ? (
              <>
                <strong>HSO &amp; Incoterms 2020 Referential Simulator:</strong> review referential technical specs
                in Step 1, select an Incoterm and compatible facility in Step 2, set destination in Step 3, and view{" "}
                <strong>Referential Average Price + Route Map</strong> in Step 4.
              </>
            ) : (
              <>
                <strong>Simulador Referencial HSO &amp; Incoterms 2020:</strong> consulta las especificaciones técnicas
                de referencia en el Paso 1, selecciona Incoterm e instalación compatible en el Paso 2, fija el destino en
                el Paso 3 y obtén el <strong>Precio Promedio Referencial + Mapa de Ruta</strong> en el Paso 4.
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openReportModal("pdf")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
              darkMode
                ? "bg-gray-900 border-gray-700 text-white hover:bg-gray-700"
                : "bg-slate-50 border-[#EAECEF] text-[#0D1D3A] hover:bg-slate-100"
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-red-600" />
            <span>{isUiEn ? "View PDF Report" : "Consultar Reporte PDF"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAllSteps((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
              showAllSteps
                ? "bg-[#0D1D3A] dark:bg-red-600 text-white border-transparent"
                : darkMode
                ? "bg-gray-900 border-gray-700 text-gray-200 hover:bg-gray-700"
                : "bg-white border-[#EAECEF] text-[#0D1D3A] hover:bg-slate-50"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              {showAllSteps
                ? isUiEn
                  ? "Step-by-Step View"
                  : "Vista Paso a Paso"
                : isUiEn
                ? "Show All 4 Steps"
                : "Ver los 4 Pasos"}
            </span>
          </button>
        </div>
      </div>

      {/* Main Split: 38% Guided 4-Step Wizard + 62% Progressive Checklist -> Map & Average Settlement */}
      <div className="w-full flex flex-col xl:flex-row gap-4 items-start">
        {/* LEFT (38%): Exact ArgusFK_2 4-Step Guided Wizard */}
        <div
          className={`w-full xl:w-[38%] p-5 rounded-2xl border shadow-[0_4px_20px_rgba(13,29,58,0.04)] flex flex-col gap-4 ${
            darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
          }`}
        >
          {/* Step Navigation Tabs */}
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { n: 1 as const, label: isUiEn ? "1. Report" : "1. Reporte" },
                { n: 2 as const, label: isUiEn ? "2. Origin" : "2. Origen" },
                { n: 3 as const, label: isUiEn ? "3. Dest." : "3. Destino" },
                { n: 4 as const, label: isUiEn ? "4. Summary" : "4. Resumen" },
              ]
            ).map((s) => {
              const isAct = activeStep === s.n && !showAllSteps;
              const isDone =
                s.n === 1 ||
                (s.n === 2 && Boolean(selectedState && selectedOriginId)) ||
                (s.n === 3 && Boolean(resolvedDestText)) ||
                (s.n === 4 && isQuoteUnlocked);
              return (
                <button
                  key={s.n}
                  type="button"
                  onClick={() => {
                    setShowAllSteps(false);
                    setActiveStep(s.n);
                  }}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                    isAct
                      ? "bg-[#0D1D3A] dark:bg-red-600 text-white border-transparent shadow-xs"
                      : isDone
                      ? "border-emerald-500/40 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300"
                      : darkMode
                      ? "bg-gray-900/60 border-gray-700 text-gray-300 hover:border-red-500/40"
                      : "bg-slate-50 border-[#EAECEF] text-[#646E82] hover:border-red-200"
                  }`}
                >
                  {isDone && !isAct && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>

          {/* STEP 1: Read-Only Referential Specs From Live FuelTrack Hub/Refinery Reports */}
          {(showAllSteps || activeStep === 1) && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className={`text-xs font-extrabold uppercase tracking-wider ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
                  {isUiEn ? "Step 1 · Commodity & Referential Report" : "Paso 1 · Commodity & Reporte Referencial"}
                </h4>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-red-600/10 text-red-600 dark:text-red-400">
                  {asset.symbol}
                </span>
              </div>

              {/* Referential Spec & Lock Box */}
              <div
                className={`p-4 rounded-xl border space-y-3 ${
                  darkMode ? "bg-gray-900/60 border-gray-700" : "bg-slate-50/90 border-[#EAECEF]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <FlaskConical className="w-4 h-4 text-red-600 shrink-0" />
                    <span className="line-clamp-2">{officialSpecs.reportTitle}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    <Lock className="w-3 h-3" />
                    <span>{isUiEn ? "Read-Only · Referential" : "Solo Lectura · Referencial"}</span>
                  </span>
                </div>

                <div className={`text-[11px] px-2.5 py-1.5 rounded-lg border ${darkMode ? "bg-amber-500/10 border-amber-500/25 text-amber-200" : "bg-amber-50 border-amber-200 text-amber-900"}`}>
                  <strong>{isUiEn ? "Reference Origin:" : "Origen de Referencia:"}</strong> {officialSpecs.facility} ·{" "}
                  {isUiEn ? "Subject to Q&Q lab assay at loading." : "Sujeto a ensayo de laboratorio (Q&Q) al despacho."}
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className={`p-3 rounded-xl border ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-slate-200"}`}>
                    <div className={`text-[10px] font-bold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {officialSpecs.primaryLabel}
                    </div>
                    <div className={`text-sm font-extrabold tabular-nums mt-0.5 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {officialSpecs.primaryVal}
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl border ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-slate-200"}`}>
                    <div className={`text-[10px] font-bold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {officialSpecs.secondaryLabel}
                    </div>
                    <div className={`text-sm font-extrabold tabular-nums mt-0.5 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {officialSpecs.secondaryVal}
                    </div>
                  </div>
                </div>

                <div className={`text-[11px] flex flex-wrap items-center justify-between gap-2 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                  <span>
                    <strong>ID Ref.:</strong> {officialSpecs.batchNumber}
                  </span>
                  <span>
                    <strong>Base FuelTrack:</strong> {formatMarketPrice(asset.price, asset.unit)} {asset.unit}
                  </span>
                </div>

                {/* Consult Referential Reports Buttons */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openReportModal("data")}
                    className={`py-2 px-3 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      darkMode
                        ? "bg-gray-800 border-gray-700 text-gray-100 hover:bg-gray-700"
                        : "bg-white border-slate-200 text-[#0D1D3A] hover:bg-slate-100"
                    }`}
                  >
                    <FileCheck2 className="w-3.5 h-3.5 text-red-600" />
                    <span>{isUiEn ? "Referential Sheet" : "Ficha Referencial"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openReportModal("pdf")}
                    className="py-2 px-3 rounded-xl border border-amber-500/40 bg-amber-500/12 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{isUiEn ? "Referential PDF Report" : "Reporte Referencial PDF"}</span>
                  </button>
                </div>

                {/* Quick Bilingual Download Links (Auto-detected primary + secondary language) */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] pt-0.5">
                  <span className={darkMode ? "text-gray-400" : "text-[#646E82]"}>
                    {isUiEn ? "Download PDF:" : "Descargar PDF:"}
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={isUiEn ? pdfDownloadUrlEn : pdfDownloadUrlEs}
                      download={isUiEn ? `Referential_Report_${asset.symbol}_EN.pdf` : `Reporte_Referencial_${asset.symbol}_ES.pdf`}
                      className="font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                    >
                      {isUiEn ? "English (Primary)" : "Español (Actual)"}
                    </a>
                    <span className="opacity-40">&bull;</span>
                    <a
                      href={isUiEn ? pdfDownloadUrlEs : pdfDownloadUrlEn}
                      download={isUiEn ? `Reporte_Referencial_${asset.symbol}_ES.pdf` : `Referential_Report_${asset.symbol}_EN.pdf`}
                      className="font-bold text-amber-700 dark:text-amber-300 hover:underline"
                    >
                      {isUiEn ? "Español (ES)" : "English (EN)"}
                    </a>
                  </div>
                </div>
              </div>

              {!showAllSteps && (
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  className="w-full py-2.5 rounded-xl bg-[#0D1D3A] hover:bg-[#152c54] dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>{isUiEn ? "Next: 2. Incoterm & Origin State" : "Siguiente: 2. Incoterm y Estado de Origen"}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* STEP 2: 2A Rule -> 2B State (initially unselected) -> 2C Refineries */}
          {(showAllSteps || activeStep === 2) && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <h4 className={`text-xs font-extrabold uppercase tracking-wider ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
                  {isUiEn ? "Step 2 · Incoterm 2020, State & Facility" : "Paso 2 · Incoterm 2020, Estado e Instalación"}
                </h4>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/12 text-sky-600 dark:text-sky-300">
                  ICC 2020
                </span>
              </div>

              {/* 2A. Quick Pills with real Incoterm counts + Clean Select */}
              <div className="flex flex-wrap gap-1.5">
                {QUICK_INCOTERMS.map((p) => {
                  const cnt = incotermCounts[p.code] ?? 0;
                  const disabled = origins.length > 0 && cnt === 0;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => {
                        setIncoterm(p.code);
                        if (isQuoteUnlocked && cnt > 0) {
                          runCalculation({ nextIncoterm: p.code });
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                        incoterm === p.code
                          ? "bg-[#0D1D3A] dark:bg-red-600 text-white border-transparent shadow-2xs"
                          : disabled
                          ? darkMode
                            ? "bg-gray-900/40 border-gray-800 text-gray-500 opacity-60"
                            : "bg-slate-100 border-slate-200 text-slate-400 opacity-70"
                          : darkMode
                          ? "bg-gray-900 border-gray-700 text-gray-200 hover:border-red-500/40"
                          : "bg-white border-[#EAECEF] text-[#0D1D3A] hover:border-red-300"
                      }`}
                    >
                      <span>{isUiEn ? p.labelEn : p.labelEs}</span>
                      {origins.length > 0 && (
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9px] tabular-nums ${
                            incoterm === p.code
                              ? "bg-white/20 text-white"
                              : cnt > 0
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-slate-200/70 dark:bg-gray-800 text-slate-500"
                          }`}
                        >
                          {cnt}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <select
                value={incoterm}
                onChange={(e) => {
                  const next = e.target.value as IncotermRule;
                  setIncoterm(next);
                  if (isQuoteUnlocked && (incotermCounts[next] ?? 0) > 0) {
                    runCalculation({ nextIncoterm: next });
                  }
                }}
                className={`w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border focus:outline-none focus:ring-2 focus:ring-red-500/30 ${
                  darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50/90 border-[#EAECEF] text-[#0D1D3A]"
                }`}
              >
                {ALL_INCOTERMS.map((g) => (
                  <optgroup key={g.groupEn} label={isUiEn ? g.groupEn : g.groupEs}>
                    {g.items.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {isUiEn ? opt.labelEn : opt.labelEs} ({incotermCounts[opt.value] ?? 0})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              {/* 2B. Strictly Filtered Producing States for active Incoterm */}
              <div>
                <div className={`text-[10px] font-bold uppercase mb-1.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                  {isUiEn
                    ? `2B. Compatible States for ${incoterm} Delivery (${stateGroups.length} available · ${compatibleOrigins.length} points)`
                    : `2B. Estados Compatibles para Entrega ${incoterm} (${stateGroups.length} disponibles · ${compatibleOrigins.length} puntos)`}
                </div>
                {loadingOrigins ? (
                  <div className="h-9 rounded-xl hso-skeleton" />
                ) : stateGroups.length === 0 ? (
                  <div
                    className={`p-3 rounded-xl border text-[11px] space-y-2 ${
                      darkMode
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                        : "bg-amber-50 border-amber-200 text-amber-950"
                    }`}
                  >
                    <div>
                      {isUiEn ? (
                        <>
                          No facility for <strong>{asset.symbol}</strong> operates under <strong>{incoterm}</strong>.
                          Select an enabled rule for this origin:
                        </>
                      ) : (
                        <>
                          Ninguna instalación de <strong>{asset.symbol}</strong> opera bajo <strong>{incoterm}</strong>.
                          Selecciona una regla habilitada para este origen:
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_INCOTERMS.filter((q) => (incotermCounts[q.code] ?? 0) > 0).map((q) => (
                        <button
                          key={q.code}
                          type="button"
                          onClick={() => setIncoterm(q.code)}
                          className="px-2 py-1 rounded-lg bg-[#0D1D3A] dark:bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                        >
                          {isUiEn ? `Switch to ${q.code}` : `Cambiar a ${q.code}`} ({incotermCounts[q.code]})
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {stateGroups.map((g) => (
                      <button
                        key={g.state}
                        type="button"
                        onClick={() => {
                          setSelectedState(g.state);
                          if (g.facilities.length > 0) {
                            setSelectedOriginId(g.facilities[0].id);
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                          selectedState === g.state
                            ? "bg-[#0D1D3A] dark:bg-red-600 border-transparent text-white shadow-2xs"
                            : darkMode
                            ? "border-gray-700 bg-gray-900 text-gray-200 hover:border-red-500/40"
                            : "border-[#EAECEF] bg-slate-50 text-[#0D1D3A] hover:border-[#0D1D3A]/40"
                        }`}
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>{g.state}</span>
                        <span className="text-[10px] opacity-80">({g.facilities.length})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 2C. Strictly Filtered Refineries, Wells & Ports in Selected State */}
              {selectedState && activeStateFacilities.length > 0 ? (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1 pagination-thin-scroll">
                  <div className={`text-[10px] font-bold uppercase ${darkMode ? "text-gray-300" : "text-[#0D1D3A]"}`}>
                    {isUiEn
                      ? `2C. Refineries, Wells & Terminals (${incoterm}) in ${selectedState} (${activeStateFacilities.length})`
                      : `2C. Refinerías, Pozos y Terminales ${incoterm} en ${selectedState} (${activeStateFacilities.length})`}
                  </div>
                  {activeStateFacilities.map((fac) => {
                    const nat = getFacilityNature(fac, isUiEn);
                    const sel = fac.id === selectedOriginId;
                    const diff = num(fac.fob_diff_usd_bbl ?? fac.estimated_freight_bbl);
                    return (
                      <button
                        key={fac.id}
                        type="button"
                        onClick={() => {
                          setSelectedOriginId(fac.id);
                          if (isQuoteUnlocked) {
                            runCalculation({ nextOriginId: fac.id });
                          }
                        }}
                        className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          sel
                            ? darkMode
                              ? "border-red-500 bg-red-600/15"
                              : "border-[#0D1D3A] bg-[#0D1D3A]/5"
                            : darkMode
                            ? "border-gray-700 bg-gray-900/50 hover:border-gray-600"
                            : "border-[#EAECEF] bg-slate-50/70 hover:border-[#0D1D3A]/35"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-extrabold ${nat.badgeClass}`}>
                              {nat.tag}
                            </span>
                            <span className={`text-xs font-bold truncate ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                              {fac.name}
                            </span>
                          </div>
                          {fac.operator && (
                            <div className={`text-[10px] truncate mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                              {fac.operator}
                            </div>
                          )}
                        </div>
                        <span className="font-mono text-[11px] font-bold text-[#0D1D3A] dark:text-red-300 shrink-0">
                          {diff >= 0 ? "+" : "-"}${Math.abs(diff).toFixed(2)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                stateGroups.length > 0 && (
                  <div
                    className={`p-3.5 rounded-xl border border-dashed text-xs ${
                      darkMode ? "bg-gray-900/40 border-gray-700 text-gray-300" : "bg-slate-50 border-[#EAECEF] text-[#646E82]"
                    }`}
                  >
                    <div className={`font-bold mb-0.5 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {isUiEn
                        ? `Select a Producing State above for ${incoterm}`
                        : `Selecciona un Estado Productor arriba para ${incoterm}`}
                    </div>
                    <div className="text-[11px]">{getIncotermRuleHelp(incoterm, isUiEn)}</div>
                  </div>
                )
              )}

              {!showAllSteps && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveStep(1)}
                    className={`py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                      darkMode ? "border-gray-700 text-gray-300" : "border-slate-200 text-[#0D1D3A]"
                    }`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> {isUiEn ? "Back" : "Atrás"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveStep(3)}
                    className="py-2 rounded-xl bg-[#0D1D3A] hover:bg-[#152c54] dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <span>{isUiEn ? "Next: 3. Destination" : "Siguiente: 3. Destino"}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: Destination Hub (196 Ports + Quick Chips) & Transport Mode */}
          {(showAllSteps || activeStep === 3) && (
            <div className="space-y-3 pt-1">
              <h4 className={`text-xs font-extrabold uppercase tracking-wider ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
                {isUiEn
                  ? `Step 3 · Destination (${metadataNodes.length || 196} Ports) & Transport`
                  : `Paso 3 · Destino (${metadataNodes.length || 196} Puertos) & Transporte`}
              </h4>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#646E82] dark:text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                  placeholder={
                    isUiEn
                      ? "Search port, country, or state (Texas, Rotterdam, Colombia...)"
                      : "Buscar puerto, país o estado (Texas, Rotterdam, Colombia...)"
                  }
                  className={`w-full pl-9 pr-8 py-2.5 text-xs font-medium rounded-xl border transition-all focus:outline-none focus:ring-2 focus:ring-red-500/30 ${
                    darkMode
                      ? "bg-gray-900 border-gray-700 text-white placeholder:text-gray-500"
                      : "bg-slate-50/90 border-[#EAECEF] text-[#0D1D3A] placeholder:text-[#94A3B8] focus:bg-white"
                  }`}
                />
                {zoneFilter.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => setZoneFilter("")}
                    aria-label={isUiEn ? "Clear destination filter" : "Limpiar filtro destino"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-gray-400 hover:text-red-500 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={zoneId}
                onChange={(e) => {
                  setCustomDestination("");
                  setZoneId(e.target.value);
                }}
                className={`w-full px-3.5 py-2.5 text-xs font-semibold rounded-xl border focus:outline-none focus:ring-2 focus:ring-red-500/30 ${
                  darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50/90 border-[#EAECEF] text-[#0D1D3A]"
                }`}
              >
                {Object.entries(groupedDestinations).map(([region, nodes]) => (
                  <optgroup key={region} label={`${region} (${nodes.length})`}>
                    {nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.country ? `${n.country} — ` : ""}
                        {n.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              <div>
                <label className={`block text-[10px] font-bold uppercase mb-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                  {isUiEn ? "Specific City / Terminal or Quick Pick" : "Ciudad / Terminal Específico o Selección Rápida"}
                </label>
                <input
                  type="text"
                  value={customDestination}
                  onChange={(e) => setCustomDestination(e.target.value)}
                  placeholder={
                    isUiEn ? "e.g. Miami FL, Dallas TX, Rotterdam, Cartagena..." : "Ej. Miami FL, Dallas TX, Rotterdam, Cartagena..."
                  }
                  className={`w-full px-3 py-2 text-xs font-semibold rounded-xl border mb-2 ${
                    darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                  }`}
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_DEST_CHIPS.map((dest) => (
                    <button
                      key={dest}
                      type="button"
                      onClick={() => setCustomDestination(dest)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors ${
                        customDestination === dest
                          ? "border-red-600 bg-red-600/10 text-red-600 dark:text-red-400"
                          : darkMode
                          ? "border-gray-700 bg-gray-900 text-gray-300 hover:border-red-500/40"
                          : "border-slate-200 bg-slate-50 text-[#0D1D3A] hover:border-red-300"
                      }`}
                    >
                      {dest.split(",")[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className={`block text-[10px] font-bold uppercase mb-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    {isUiEn ? "Transport" : "Transporte"}
                  </label>
                  <select
                    value={transportMode}
                    onChange={(e) => setTransportMode(e.target.value as IncotermTransportMode)}
                    className={`w-full px-2.5 py-2 text-xs font-semibold rounded-xl border ${
                      darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                    }`}
                  >
                    {TRANSPORT_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {isUiEn ? t.labelEn : t.labelEs}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={`block text-[10px] font-bold uppercase mb-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    {isUiEn ? "Lot Tier" : "Escala de Lote"}
                  </label>
                  <select
                    value={lotTier}
                    onChange={(e) => {
                      const next = e.target.value as IncotermLotTier;
                      setLotTier(next);
                      const found = LOT_TIERS.find((l) => l.value === next);
                      if (found && asset.unit.includes("bbl")) {
                        setQuantity(String(found.qty));
                      }
                    }}
                    className={`w-full px-2.5 py-2 text-xs font-semibold rounded-xl border ${
                      darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                    }`}
                  >
                    {LOT_TIERS.map((l) => (
                      <option key={l.value} value={l.value}>
                        {isUiEn ? l.labelEn : l.labelEs}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!showAllSteps && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveStep(2)}
                    className={`py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                      darkMode ? "border-gray-700 text-gray-300" : "border-slate-200 text-[#0D1D3A]"
                    }`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> {isUiEn ? "Back" : "Atrás"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveStep(4)}
                    className="py-2 rounded-xl bg-[#0D1D3A] hover:bg-[#152c54] dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <span>{isUiEn ? "Next: 4. Summary" : "Siguiente: 4. Resumen"}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STEP 4: Executive Deal Summary Card + Explicit Unlock Calculation Button */}
          {(showAllSteps || activeStep === 4) && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <h4 className={`text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
                  <ClipboardCheck className="w-4 h-4 text-emerald-500" />
                  <span>{isUiEn ? "Step 4 · Commercial Summary & Confirmation" : "Paso 4 · Resumen Comercial & Confirmación"}</span>
                </h4>
              </div>

              <div
                className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                  darkMode ? "bg-gray-900/60 border-emerald-500/30" : "bg-slate-50 border-emerald-200"
                }`}
              >
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className={`block text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isUiEn ? "Origin State & Facility:" : "Estado & Instalación Origen:"}
                    </span>
                    <strong className="line-clamp-1">
                      {selectedState ? `${selectedState} — ${selectedFacility?.name || "Auto"}` : "Auto FuelTrack"}
                    </strong>
                  </div>
                  <div>
                    <span className={`block text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isUiEn ? "Incoterm 2020 Rule:" : "Regla Incoterm 2020:"}
                    </span>
                    <strong className="text-emerald-600 dark:text-emerald-400">{incoterm} (ICC 2020)</strong>
                  </div>
                  <div>
                    <span className={`block text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isUiEn ? "Delivery Destination:" : "Destino de Entrega:"}
                    </span>
                    <strong className="line-clamp-1">{resolvedDestText}</strong>
                  </div>
                  <div>
                    <span className={`block text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isUiEn ? "Transport & Lot:" : "Transporte & Lote:"}
                    </span>
                    <strong className="line-clamp-1">{`${resolvedModeText} · ${resolvedLotText}`}</strong>
                  </div>
                </div>
                <div className={`pt-2 border-t text-[10px] flex justify-between ${darkMode ? "border-gray-700 text-gray-400" : "border-slate-200 text-[#646E82]"}`}>
                  <span>{isUiEn ? "Technical Reference:" : "Referencia Técnica:"}</span>
                  <strong className={darkMode ? "text-gray-200" : "text-[#0D1D3A]"}>
                    {officialSpecs.apiText} · {officialSpecs.sulfurText}
                  </strong>
                </div>
              </div>

              <div>
                <label className={`block text-[10px] font-bold uppercase mb-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                  {isUiEn ? "Exact Shipment Volume" : "Volumen Exacto del Envío"} ({asset.unit.replace("USD/", "")})
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className={`w-full px-3.5 py-2 text-sm font-bold tabular-nums rounded-xl border ${
                    darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                  }`}
                />
              </div>

              {quoteError && (
                <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-600 dark:text-red-400">
                  {quoteError}
                </div>
              )}

              {!showAllSteps && (
                <button
                  type="button"
                  onClick={() => setActiveStep(3)}
                  className={`w-full py-1.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    darkMode ? "border-gray-700 text-gray-300" : "border-slate-200 text-[#0D1D3A]"
                  }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> {isUiEn ? "Adjust Destination" : "Ajustar Destino"}
                </button>
              )}

              {/* Primary CTA strictly inside Step 4 (ArgusFK_2 progressive unlock flow) */}
              <button
                type="button"
                disabled={loadingQuote}
                onClick={() => runCalculation()}
                className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Anchor className="w-4 h-4" />
                <span>
                  {loadingQuote
                    ? isUiEn
                      ? "Calculating Route & Average Price..."
                      : "Calculando Ruta y Precio Promedio..."
                    : isUiEn
                    ? "Calculate Average Shipping Price & Show Map"
                    : "Calcular Precio Promedio de Envío y Mostrar Mapa"}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* RIGHT (62%): Progressive Pre-Calculation Summary Checklist -> Animated Loading -> Unlocked Map & Average Price */}
        <div className="w-full xl:w-[62%] flex flex-col gap-4">
          <AnimatePresence mode="wait">
            {loadingQuote ? (
              <HsoLoadingOverlay
                key="incoterm-loading"
                variant="panel"
                title={
                  isUiEn
                    ? `Calculating Average Shipping Price · ${asset.symbol}`
                    : `Calculando Precio Promedio de Envío · ${asset.symbol}`
                }
                subtitle={
                  isUiEn
                    ? "Validating referential refinery/port parameters, plotting geodesic route, and computing Incoterm 2020..."
                    : "Validando parámetros referenciales de refinería/puerto, trazando ruta geodésica y liquidando Incoterm 2020..."
                }
                steps={
                  isUiEn
                    ? ["Quality Reference", "Route Map & Freight", "Average Price Breakdown"]
                    : ["Referencia de Calidad", "Mapa Cartográfico & Flete", "Cálculo de Precio Promedio"]
                }
                activeStep={loadingPhase}
              />
            ) : !isQuoteUnlocked ? (
              /* PROGRESSIVE PRE-UNLOCK FLOW CARD (EXACT ARGUSFK_2 PATTERN BEFORE STEP 4 CONFIRMATION) */
              <motion.div
                key="incoterm-awaiting"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className={`p-5 rounded-2xl border shadow-[0_4px_20px_rgba(13,29,58,0.04)] flex flex-col gap-4 ${
                  darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-600/12 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                    <ClipboardCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className={`text-sm sm:text-base font-extrabold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {isUiEn
                        ? "Complete the 4 Workflow Steps to Unlock Average Price & Route Map"
                        : "Completa los 4 Pasos del Flujo para Desbloquear el Precio Promedio y el Mapa de Ruta"}
                    </h3>
                    <p className={`text-xs mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isUiEn
                        ? "Review each step on the left panel. Interactive cartography and delivered average breakdown will appear once Step 4 is confirmed."
                        : "Revisa cada paso en el panel izquierdo. La cartografía interactiva y el desglose promedio entregado se mostrarán una vez confirmes el Paso 4."}
                    </p>
                  </div>
                </div>

                {/* Live Interactive 4-Row Flow Checklist */}
                <div className="space-y-2 text-xs">
                  {(
                    [
                      {
                        step: 1 as const,
                        done: true,
                        title: isUiEn
                          ? "Step 1 · Commodity & Referential Report (Read-Only)"
                          : "Paso 1 · Commodity y Reporte Referencial (Solo Lectura)",
                        val: `${asset.symbol} · ${asset.name} (${officialSpecs.apiText} · ${officialSpecs.sulfurText})`,
                        action: isUiEn ? "View" : "Consultar",
                      },
                      {
                        step: 2 as const,
                        done: Boolean(selectedState && selectedFacility),
                        title: isUiEn
                          ? "Step 2 · Incoterm 2020 & Origin Facility"
                          : "Paso 2 · Incoterm 2020 e Instalación de Origen",
                        val:
                          selectedState && selectedFacility
                            ? `[${incoterm}] ${selectedState} — ${selectedFacility.name}`
                            : isUiEn
                            ? `Pending: Select State & Facility in Step 2 (Active rule: ${incoterm})`
                            : `Pendiente: Elige Estado y Refinería en Paso 2 (Regla actual: ${incoterm})`,
                        action:
                          selectedState && selectedFacility
                            ? isUiEn
                              ? "Edit"
                              : "Editar"
                            : isUiEn
                            ? "Select →"
                            : "Seleccionar →",
                      },
                      {
                        step: 3 as const,
                        done: Boolean(resolvedDestText),
                        title: isUiEn
                          ? "Step 3 · Delivery Destination & Transport"
                          : "Paso 3 · Destino de Entrega y Transporte",
                        val: `${resolvedDestText} (${resolvedModeText} · ${resolvedLotText})`,
                        action: isUiEn ? "Edit" : "Editar",
                      },
                      {
                        step: 4 as const,
                        done: false,
                        title: isUiEn
                          ? "Step 4 · Average Settlement & Route Map"
                          : "Paso 4 · Liquidación Promedio e Impresión de Ruta",
                        val: isUiEn
                          ? `Volume: ${Number(quantity || 0).toLocaleString("en-US")} ${asset.unit.replace("USD/", "")} — Ready to confirm in Step 4`
                          : `Volumen: ${Number(quantity || 0).toLocaleString("en-US")} ${asset.unit.replace("USD/", "")} — Listo para confirmar en Paso 4`,
                        action: isUiEn ? "Finish →" : "Finalizar →",
                      },
                    ]
                  ).map((row) => (
                    <button
                      key={row.step}
                      type="button"
                      onClick={() => {
                        setShowAllSteps(false);
                        setActiveStep(row.step);
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                        row.done
                          ? darkMode
                            ? "bg-emerald-500/8 border-emerald-500/30 hover:border-emerald-400/50"
                            : "bg-emerald-50/70 border-emerald-200 hover:border-emerald-300"
                          : darkMode
                          ? "bg-gray-900/50 border-gray-700 hover:border-red-500/40"
                          : "bg-slate-50 border-[#EAECEF] hover:border-red-200"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                            row.done
                              ? "bg-emerald-600 text-white"
                              : darkMode
                              ? "bg-gray-700 text-gray-300"
                              : "bg-slate-200 text-[#0D1D3A]"
                          }`}
                        >
                          {row.done ? "✓" : row.step}
                        </span>
                        <div className="min-w-0">
                          <div className={`text-[10px] font-bold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                            {row.title}
                          </div>
                          <div className={`font-bold truncate ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                            {row.val}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-red-600 dark:text-red-400 shrink-0">{row.action}</span>
                    </button>
                  ))}
                </div>

                {/* HSO Skeleton Preview Until Step 4 Confirmation */}
                <div
                  className={`p-4 rounded-xl border border-dashed space-y-2.5 ${
                    darkMode ? "bg-gray-900/40 border-gray-700" : "bg-slate-50/60 border-slate-200"
                  }`}
                >
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="h-12 rounded-xl hso-skeleton" />
                    <div className="h-12 rounded-xl hso-skeleton" />
                    <div className="h-12 rounded-xl hso-skeleton" />
                  </div>
                  <div className="h-36 rounded-xl hso-skeleton" />
                  <div className={`text-center text-[11px] font-semibold ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    {isUiEn
                      ? "Awaiting Step 4 confirmation to unlock Freight Route Map & Estimated Average Price..."
                      : "Esperando confirmación del Paso 4 para revelar Mapa Cartográfico y Precio Promedio Estimado..."}
                  </div>
                </div>
              </motion.div>
            ) : (
              /* UNLOCKED FULL RESULTS + INTERACTIVE MAP + SETTLEMENT BREAKDOWN */
              <motion.div
                key="incoterm-results"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22 }}
                className="flex flex-col gap-4"
              >
                <InteractiveFreightMap
                  originLat={dv.origin?.lat ?? selectedFacility?.lat ?? 35.985}
                  originLon={dv.origin?.lon ?? selectedFacility?.lon ?? -96.767}
                  destLat={dv.destination?.lat ?? selectedZoneNode?.lat ?? 29.7604}
                  destLon={dv.destination?.lon ?? selectedZoneNode?.lon ?? -95.3698}
                  originName={q?.origin_node_name || q?.origin_refinery_or_basin || asset.basin_hub || "Primary Hub"}
                  destName={dv.destination?.resolved_name || q?.zone_name || selectedZoneNode?.name || "Houston, TX"}
                  originCountryOrState={[selectedFacility?.state, selectedFacility?.country, selectedState].filter(Boolean).join(", ")}
                  destCountryOrState={
                    dv.destination?.country ||
                    q?.zone_country ||
                    (!customDestination.trim() ? selectedZoneNode?.country : undefined) ||
                    ""
                  }
                  incoterm={q?.incoterm || incoterm}
                  transportMode={lg.transport_mode || transportMode}
                  transportModeLabel={lg.transport_mode_label || "Auto / Pipeline"}
                  distanceMiles={routeMiles}
                  distanceKm={routeKm}
                  transitTime={lg.transit_time_estimated || "Referencial"}
                  landedPriceBbl={finalBbl || undefined}
                  activeZoneId={q?.zone_id || zoneId}
                  onSelectDestination={handleMapSelect}
                />

                {quoteResult && q && (
                  <div
                    className={`p-5 rounded-2xl border shadow-[0_4px_20px_rgba(13,29,58,0.04)] space-y-4 ${
                      darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {isUiEn
                            ? `Estimated Average Shipping Price (Referential · ${q.incoterm})`
                            : `Precio Promedio Estimado de Envío (Referencial · ${q.incoterm})`}
                        </span>
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={submittingOdooQuote}
                          onClick={handleSubmitIncotermToOdoo}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>
                            {submittingOdooQuote
                              ? "Enviando..."
                              : odooQuoteRef
                              ? `Registrada (${odooQuoteRef})`
                              : "Registrar en Odoo"}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div className={`p-4 rounded-xl border ${darkMode ? "bg-gray-900/60 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                        <div className={`text-[10px] font-bold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                          {isUiEn ? "Delivered Average Unit Price" : "Precio Promedio Unitario Entregado"}
                        </div>
                        <div className={`text-2xl font-extrabold tabular-nums mt-1 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                          {formatMarketPrice(quoteResult.average_estimated_unit_price, quoteResult.unit)}{" "}
                          <span className="text-xs font-semibold opacity-70">{quoteResult.unit}</span>
                        </div>
                        <div className={`text-[11px] mt-1 tabular-nums ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                          ${finalBbl.toFixed(2)}/bbl &bull; ${num(q.prices?.usd_mt ?? finalBbl * 7.33).toFixed(2)}/MT &bull; $
                          {num(q.prices?.usd_gal ?? finalBbl / 42).toFixed(4)}/gal &bull; $
                          {num(q.prices?.usd_liter ?? finalBbl / 158.987).toFixed(4)}/L
                        </div>
                      </div>

                      <div className="p-4 rounded-xl border border-emerald-500/35 bg-emerald-500/8">
                        <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                          {isUiEn ? "Estimated Total Average" : "Total Promedio Estimado"} ({quoteResult.quantity.toLocaleString("en-US")}{" "}
                          {quoteResult.unit.replace("USD/", "")})
                        </div>
                        <div className="text-2xl font-extrabold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                          ${quoteResult.average_estimated_total_usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
                        </div>
                        <div className={`text-[11px] mt-1 ${darkMode ? "text-gray-300" : "text-[#0D1D3A]"}`}>
                          Ex-Tax: <strong>${num(exTax.usd_bbl ?? subExTax).toFixed(2)}/bbl</strong> &bull; Inc-Tax:{" "}
                          <strong>${num(incTax.usd_bbl ?? finalBbl).toFixed(2)}/bbl</strong>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className={`p-3 rounded-xl border ${darkMode ? "bg-gray-900/40 border-gray-700" : "bg-white border-[#EAECEF]"}`}>
                        <div className={`text-[10px] font-bold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                          {isUiEn
                            ? `1. Origin Base [${q.origin_incoterm_point || q.incoterm}]`
                            : `1. Base Origen [${q.origin_incoterm_point || q.incoterm}]`}
                        </div>
                        <div className={`text-base font-extrabold tabular-nums mt-0.5 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                          ${originSubtotal.toFixed(2)} /bbl
                        </div>
                      </div>
                      <div className={`p-3 rounded-xl border ${darkMode ? "bg-gray-900/40 border-gray-700" : "bg-white border-[#EAECEF]"}`}>
                        <div className={`text-[10px] font-bold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                          {isUiEn ? "2. Freight, Insurance & Terminal" : "2. Flete, Seguro & Terminal"}
                        </div>
                        <div className="text-base font-extrabold tabular-nums mt-0.5 text-red-600 dark:text-red-400">
                          +${logisticsAdder.toFixed(2)} /bbl
                        </div>
                      </div>
                      <div className={`p-3 rounded-xl border ${darkMode ? "bg-gray-900/40 border-gray-700" : "bg-white border-[#EAECEF]"}`}>
                        <div className={`text-[10px] font-bold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                          {isUiEn ? "3. Final Delivered Average" : "3. Promedio Entregado Final"}
                        </div>
                        <div className="text-base font-extrabold tabular-nums mt-0.5 text-emerald-600 dark:text-emerald-400">
                          ${finalBbl.toFixed(2)} /bbl
                        </div>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className={`border-b text-[10px] uppercase tracking-wider ${darkMode ? "border-gray-700 text-gray-400" : "border-[#EAECEF] text-[#646E82]"}`}>
                            <th className="py-2 pr-3 font-bold">
                              {isUiEn ? "Logistics & Incoterm Component" : "Componente Logístico & Incoterm"}
                            </th>
                            <th className="py-2 px-3 font-bold text-right">USD / bbl</th>
                            <th className="py-2 pl-3 font-bold text-right">USD / gal</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y tabular-nums ${darkMode ? "divide-gray-700/70" : "divide-slate-100"}`}>
                          {[
                            { label: isUiEn ? "FuelTrack Base Marker Benchmark" : "Benchmark Marcador Base FuelTrack", val: baseVal },
                            { label: isUiEn ? "Origin Terminal / Basin Differential" : "Diferencial Terminal / Cuenca de Origen", val: origDiff },
                            { label: isUiEn ? "Pipeline Gathering / Pumping Tariff" : "Tarifa Bombeo / Recolección Oleoducto", val: pipeVal },
                            { label: isUiEn ? "Wharfage & Pier Handling Fees" : "Gastos de Muelle & Embarque (Wharfage)", val: dockVal },
                            { label: isUiEn ? "Freight Transport to Destination" : "Flete Efectivo de Transporte a Destino", val: freightVal },
                            { label: isUiEn ? "FuelTrack FSC Fuel Surcharge" : "Recargo Combustible FSC FuelTrack", val: fscVal },
                            { label: isUiEn ? "Destination Receiving Terminal Fee" : "Tarifa Terminal de Recepción en Destino", val: termVal },
                            { label: isUiEn ? "Marine Insurance & API MPMS Shrinkage" : "Seguro de Travesía & Merma API MPMS", val: insVal + shrinkVal },
                            { label: isUiEn ? "Quality Adjustment (FuelTrack Reference)" : "Ajuste por Calidad (Referencia FuelTrack)", val: qualVal },
                            { label: isUiEn ? "Wholesale Volume Discount" : "Descuento por Volumen Mayorista", val: discVal },
                            { label: isUiEn ? "Subtotal Delivered Ex-Tax" : "Subtotal Entregado Ex-Tax", val: subExTax, bold: true },
                            {
                              label: isUiEn
                                ? `Jurisdiction Taxes (${dv.tax_jurisdiction?.jurisdiction_name || q.zone_country || "Destination"})`
                                : `Impuestos Jurisdicción (${dv.tax_jurisdiction?.jurisdiction_name || q.zone_country || "Destino"})`,
                              val: taxVal,
                            },
                            {
                              label: isUiEn ? "TOTAL DELIVERED AVERAGE INC-TAX" : "TOTAL PROMEDIO ENTREGADO INC-TAX",
                              val: finalBbl,
                              highlight: true,
                            },
                          ].map((r) => (
                            <tr key={r.label} className={r.highlight ? (darkMode ? "bg-emerald-500/10" : "bg-emerald-50/70") : ""}>
                              <td className={`py-2 pr-3 ${r.highlight || r.bold ? "font-extrabold" : "font-medium"} ${r.highlight ? "text-emerald-700 dark:text-emerald-300" : darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
                                {r.label}
                              </td>
                              <td className={`py-2 px-3 text-right font-mono font-bold ${r.highlight ? "text-emerald-600 dark:text-emerald-400" : ""}`}>
                                {r.val < 0 ? "-" : ""}${Math.abs(r.val).toFixed(2)}
                              </td>
                              <td className="py-2 pl-3 text-right font-mono opacity-80">
                                {r.val < 0 ? "-" : ""}${Math.abs(r.val / 42).toFixed(4)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className={`pt-3 border-t text-[11px] space-y-1.5 ${darkMode ? "border-gray-700 text-gray-400" : "border-[#EAECEF] text-[#646E82]"}`}>
                      <div className="italic">{quoteResult.disclaimer}</div>
                      {lg.regulatory_basis && (
                        <div>
                          <strong>{isUiEn ? "Regulatory Basis:" : "Marco Regulatorio:"}</strong> {lg.regulatory_basis}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <Clock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>
                          {isUiEn ? "Updated:" : "Actualizado:"}{" "}
                          {new Date(quoteResult.quote.timestamp || asset.source_timestamp).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Referential Terminal/Refinery Reports Modal (2 Tabs: Referential PDF Viewer + Live Spec Breakdown) */}
      <AnimatePresence>
        {assayModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setAssayModalOpen(false)}
            className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              className={`max-w-4xl w-full max-h-[90vh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col ${
                darkMode ? "bg-gray-900 border-gray-700 text-gray-100" : "bg-white border-[#EAECEF] text-[#0D1D3A]"
              }`}
            >
              <div className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${darkMode ? "border-gray-700" : "border-[#EAECEF]"}`}>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
                    <FileCheck2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold">
                      {officialSpecs.reportTitle}
                    </h3>
                    <p className={`text-[11px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {assayData
                        ? `${assayData.refinery_or_terminal} · ${assayData.batch_number}`
                        : `${asset.symbol} · ${asset.name}`}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {/* Language Switcher ES | EN */}
                  <div
                    className={`inline-flex p-0.5 rounded-xl border text-[11px] font-extrabold ${
                      darkMode ? "bg-gray-800 border-gray-700" : "bg-slate-100 border-slate-200"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setReportLang("es")}
                      className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        reportLang === "es" ? "bg-[#0D1D3A] text-white" : darkMode ? "text-gray-300" : "text-[#646E82]"
                      }`}
                    >
                      ES
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportLang("en")}
                      className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        reportLang === "en" ? "bg-[#0D1D3A] text-white" : darkMode ? "text-gray-300" : "text-[#646E82]"
                      }`}
                    >
                      EN
                    </button>
                  </div>

                  <div
                    className={`inline-flex p-0.5 rounded-xl border text-xs font-bold ${
                      darkMode ? "bg-gray-800 border-gray-700" : "bg-slate-100 border-slate-200"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setAssayTab("pdf")}
                      className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        assayTab === "pdf" ? "bg-red-600 text-white" : darkMode ? "text-gray-300" : "text-[#646E82]"
                      }`}
                    >
                      {isReportEn ? "Referential PDF" : "Visor PDF Referencial"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssayTab("data")}
                      className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        assayTab === "data" ? "bg-[#0D1D3A] dark:bg-red-600 text-white" : darkMode ? "text-gray-300" : "text-[#646E82]"
                      }`}
                    >
                      {isReportEn ? "Technical Specs" : "Datos Técnicos"}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAssayModalOpen(false)}
                    className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-gray-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
                {assayData?.disclaimer && (
                  <div
                    className={`p-3 rounded-xl border text-[11px] leading-relaxed ${
                      darkMode
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                        : "bg-amber-50 border-amber-200 text-amber-950"
                    }`}
                  >
                    <strong>{isReportEn ? "Referential Notice (Non-Certified):" : "Aviso de Referencia (No Certificado):"}</strong>{" "}
                    {assayData.disclaimer}
                  </div>
                )}

                {assayTab === "pdf" ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`text-[11px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                        {isReportEn
                          ? `Live FuelTrack referential technical report for ${officialSpecs.facility} (Read-Only · ${reportLang.toUpperCase()}).`
                          : `Reporte técnico referencial en vivo FuelTrack para ${officialSpecs.facility} (Solo Lectura · ${reportLang.toUpperCase()}).`}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={isUiEn ? pdfDownloadUrlEn : pdfDownloadUrlEs}
                          download={
                            isUiEn
                              ? `Referential_Report_${asset.symbol}_EN.pdf`
                              : `Reporte_Referencial_${asset.symbol}_ES.pdf`
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>{isUiEn ? "Download PDF (EN)" : "Descargar PDF (ES)"}</span>
                        </a>
                        <a
                          href={isUiEn ? pdfDownloadUrlEs : pdfDownloadUrlEn}
                          download={
                            isUiEn
                              ? `Reporte_Referencial_${asset.symbol}_ES.pdf`
                              : `Referential_Report_${asset.symbol}_EN.pdf`
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold ${
                            darkMode
                              ? "border-amber-500/40 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20"
                              : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                          }`}
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>{isUiEn ? "Descargar en Español (ES)" : "Download in English (EN)"}</span>
                        </a>
                        <a
                          href={pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold ${
                            darkMode ? "border-gray-700 text-gray-200 hover:bg-gray-800" : "border-slate-200 text-[#0D1D3A] hover:bg-slate-50"
                          }`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{isReportEn ? "Open Tab" : "Abrir Pestaña"}</span>
                        </a>
                      </div>
                    </div>
                    <iframe
                      key={`${asset.symbol}-${selectedOriginId}-${reportLang}`}
                      title={`Referential Report PDF ${asset.symbol} (${reportLang.toUpperCase()})`}
                      src={pdfUrl}
                      className={`w-full h-[62vh] min-h-[420px] rounded-xl border ${
                        darkMode ? "border-gray-700 bg-gray-950" : "border-slate-200 bg-slate-50"
                      }`}
                    />
                  </div>
                ) : assayLoading ? (
                  <HsoLoadingOverlay
                    variant="panel"
                    title={isReportEn ? "Loading Live Referential Report" : "Cargando Reporte Referencial en Vivo"}
                    subtitle={
                      isReportEn
                        ? "Fetching terminal/refinery technical parameters and live FuelTrack timestamp..."
                        : "Consultando parámetros técnicos por refinería/puerto y actualización FuelTrack..."
                    }
                    steps={
                      isReportEn
                        ? ["Refinery / Port", "Tech Standards", "Live Timestamp"]
                        : ["Refinería / Puerto", "Normas Técnicas", "Actualización en Vivo"]
                    }
                    activeStep={1}
                  />
                ) : !assayData ? (
                  <div className="p-8 text-center text-slate-500">
                    {isReportEn
                      ? `Extended referential datasheet not available for ${asset.symbol}.`
                      : `No se encontró ficha técnica referencial extendida para ${asset.symbol}.`}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className={`p-3 rounded-xl border ${darkMode ? "bg-gray-800 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                        <div className="text-[10px] opacity-70 uppercase font-bold">
                          {isReportEn ? "Reference Refinery / Port" : "Refinería / Puerto de Referencia"}
                        </div>
                        <div className="font-bold mt-0.5">{assayData.refinery_or_terminal}</div>
                      </div>
                      <div className={`p-3 rounded-xl border ${darkMode ? "bg-gray-800 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                        <div className="text-[10px] opacity-70 uppercase font-bold">
                          {isReportEn ? "Ref. ID & FuelTrack Live Feed" : "ID Ref. & Actualización FuelTrack"}
                        </div>
                        <div className="font-bold mt-0.5">
                          {assayData.batch_number} &bull; {assayData.sample_date}
                        </div>
                      </div>
                      <div className={`p-3 rounded-xl border ${darkMode ? "bg-gray-800 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                        <div className="text-[10px] opacity-70 uppercase font-bold">
                          {isReportEn ? "Validation Status" : "Estado de Validación"}
                        </div>
                        <div className="font-bold text-amber-700 dark:text-amber-300 mt-0.5">
                          {assayData.validation_status || (isReportEn ? "Referential · Pending Q&Q" : "Referencial · Pendiente Q&Q")}
                        </div>
                      </div>
                    </div>

                    {assayData.astm_standards?.length > 0 && (
                      <div>
                        <h4 className="font-extrabold uppercase text-[11px] mb-2">
                          {isReportEn ? "Referential Physicochemical Parameters" : "Parámetros Fisicoquímicos Referenciales"}
                        </h4>
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-gray-700">
                          <table className="w-full text-left border-collapse">
                            <thead className={darkMode ? "bg-gray-800" : "bg-slate-50"}>
                              <tr className="text-[10px] uppercase">
                                <th className="py-2 px-3">{isReportEn ? "Property" : "Propiedad"}</th>
                                <th className="py-2 px-3">{isReportEn ? "Method" : "Método"}</th>
                                <th className="py-2 px-3">{isReportEn ? "Base Spec" : "Especificación Base"}</th>
                                <th className="py-2 px-3">{isReportEn ? "Referential Value" : "Valor Referencial"}</th>
                                <th className="py-2 px-3">{isReportEn ? "Status" : "Condición"}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
                              {assayData.astm_standards.map((st, idx) => (
                                <tr key={`${st.method}-${idx}`}>
                                  <td className="py-2 px-3 font-semibold">{st.property}</td>
                                  <td className="py-2 px-3 font-mono">{st.method}</td>
                                  <td className="py-2 px-3">{st.specification}</td>
                                  <td className="py-2 px-3 font-bold text-[#0D1D3A] dark:text-white">{st.result}</td>
                                  <td className="py-2 px-3">
                                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                                      {st.status}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {(assayData.profile_rows && assayData.profile_rows.length > 0) ? (
                      <div>
                        <h4 className="font-extrabold uppercase text-[11px] mb-2">
                          {assayData.profile_section_title ||
                            (isReportEn ? "Referential Technical Profile" : "Perfil Técnico Referencial")}
                        </h4>
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-gray-700">
                          <table className="w-full text-left border-collapse">
                            <thead className={darkMode ? "bg-gray-800" : "bg-slate-50"}>
                              <tr className="text-[10px] uppercase">
                                <th className="py-2 px-3">
                                  {assayData.profile_columns?.[0] ||
                                    (isReportEn ? "Component / Fraction" : "Componente / Fracción")}
                                </th>
                                <th className="py-2 px-3">
                                  {assayData.profile_columns?.[1] || (isReportEn ? "Range / Base" : "Rango / Base")}
                                </th>
                                <th className="py-2 px-3 text-right">
                                  {assayData.profile_columns?.[2] || (isReportEn ? "Reference" : "Referencia")}
                                </th>
                                <th className="py-2 px-3 text-right">
                                  {assayData.profile_columns?.[3] || (isReportEn ? "Method / Wt %" : "Método / % Peso")}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-gray-800 tabular-nums">
                              {assayData.profile_rows.map((pr, idx) => (
                                <tr key={`${pr.col1}-${idx}`}>
                                  <td className="py-2 px-3 font-semibold">{pr.col1}</td>
                                  <td className="py-2 px-3">{pr.col2}</td>
                                  <td className="py-2 px-3 text-right font-bold">{pr.col3}</td>
                                  <td className="py-2 px-3 text-right">{pr.col4}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : (
                      assayData.distillation_cuts?.length > 0 && (
                        <div>
                          <h4 className="font-extrabold uppercase text-[11px] mb-2">
                            {isReportEn ? "Estimated Referential TBP Profile" : "Perfil TBP Referencial Estimado"}
                          </h4>
                          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-gray-700">
                            <table className="w-full text-left border-collapse">
                              <thead className={darkMode ? "bg-gray-800" : "bg-slate-50"}>
                                <tr className="text-[10px] uppercase">
                                  <th className="py-2 px-3">{isReportEn ? "Fraction" : "Fracción"}</th>
                                  <th className="py-2 px-3">{isReportEn ? "Temp. Range" : "Rango Temp."}</th>
                                  <th className="py-2 px-3 text-right">% Vol</th>
                                  <th className="py-2 px-3 text-right">{isReportEn ? "Wt %" : "% Peso"}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-gray-800 tabular-nums">
                                {assayData.distillation_cuts.map((c, idx) => (
                                  <tr key={`${c.fraction}-${idx}`}>
                                    <td className="py-2 px-3 font-semibold">{c.fraction}</td>
                                    <td className="py-2 px-3">{c.temp_range}</td>
                                    <td className="py-2 px-3 text-right font-bold">
                                      {c.yield_vol_pct !== undefined ? `${Number(c.yield_vol_pct).toFixed(1)}%` : "—"}
                                    </td>
                                    <td className="py-2 px-3 text-right">
                                      {c.yield_wt_pct !== undefined ? `${Number(c.yield_wt_pct).toFixed(1)}%` : "—"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )
                    )}
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default PhysicalIncotermFlow;
