import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Anchor,
  CheckCircle2,
  Compass,
  Globe2,
  MapPin,
  Maximize2,
  Navigation,
  RotateCcw,
  Ship,
  Truck,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { FUELTRACK_GEO_MAPS } from "../../data/geoMapsData";
import { IncotermTransportMode } from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";

export interface MapDestinationSelection {
  destinationName: string;
  zoneId: string;
  suggestedMode: IncotermTransportMode;
}

interface InteractiveFreightMapProps {
  originLat?: number;
  originLon?: number;
  destLat?: number;
  destLon?: number;
  originName?: string;
  destName?: string;
  originCountryOrState?: string;
  destCountryOrState?: string;
  incoterm?: string;
  transportMode?: string;
  transportModeLabel?: string;
  distanceMiles?: number;
  distanceKm?: number;
  transitTime?: string;
  landedPriceBbl?: number;
  activeZoneId?: string;
  onSelectDestination: (selection: MapDestinationSelection) => void;
}

interface PendingTarget {
  destName: string;
  zoneId: string;
  suggestedMode: IncotermTransportMode;
  codeOrIso: string;
}

const KEY_HUB_STATES = new Set([
  "TX", "LA", "OK", "NM", "ND", "WY", "CO", "IL", "PA", "NY", "NJ", "CA", "FL", "WA", "GA", "MS",
]);

const QUICK_CORRIDORS: Array<{
  label: string;
  sub: string;
  matchTokens: string[];
  selection: MapDestinationSelection;
}> = [
  {
    label: "Houston USGC",
    sub: "Pipeline · Gulf Hub",
    matchTokens: ["houston", "usgc"],
    selection: { destinationName: "Houston, Texas, USA", zoneId: "HOUSTON_USGC", suggestedMode: "pipeline" },
  },
  {
    label: "New York Harbor",
    sub: "Marine Barge · PADD 1",
    matchTokens: ["new york", "nyh", "newark"],
    selection: { destinationName: "New York Harbor, NY, USA", zoneId: "NYH_PADD1", suggestedMode: "marine_barge" },
  },
  {
    label: "Rotterdam (ARA)",
    sub: "Ocean Tanker · EU",
    matchTokens: ["rotterdam", "amsterdam", "ara"],
    selection: { destinationName: "Rotterdam, Netherlands", zoneId: "ROTTERDAM_ARA", suggestedMode: "ocean_tanker" },
  },
  {
    label: "Singapore Jurong",
    sub: "VLCC · Asia-Pacific",
    matchTokens: ["singapore", "singapur", "jurong"],
    selection: { destinationName: "Singapore, Jurong Hub", zoneId: "SINGAPORE_HUB", suggestedMode: "ocean_tanker" },
  },
  {
    label: "Cartagena, CO",
    sub: "Aframax · Caribbean",
    matchTokens: ["cartagena"],
    selection: { destinationName: "Cartagena, Colombia", zoneId: "CARTAGENA_COL", suggestedMode: "ocean_tanker" },
  },
  {
    label: "Veracruz, MX",
    sub: "Tanker · Gulf of Mexico",
    matchTokens: ["veracruz"],
    selection: { destinationName: "Veracruz, Mexico", zoneId: "VERACRUZ_MEX", suggestedMode: "ocean_tanker" },
  },
];

function usLatLonToXY(lat: number, lon: number) {
  const cLat = Math.max(24.5, Math.min(49.5, Number(lat) || 29.76));
  const cLon = Math.max(-125.0, Math.min(-66.5, Number(lon) || -95.36));
  const x = 38.0 + ((cLon + 125.0) / 58.5) * 490.0;
  const y = 18.0 + ((49.5 - cLat) / 25.0) * 295.0;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

function worldLatLonToXY(lat: number, lon: number) {
  const cLat = Math.max(-58.0, Math.min(76.0, Number(lat) || 0));
  const cLon = Math.max(-170.0, Math.min(180.0, Number(lon) || 0));
  const x = 18.0 + ((cLon + 170.0) / 350.0) * 516.0;
  const y = 16.0 + ((76.0 - cLat) / 134.0) * 308.0;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

function isCoordInUS(lat: number, lon: number) {
  return lat >= 24.0 && lat <= 50.0 && lon >= -126.0 && lon <= -66.0;
}

function hasToken(haystack: string, token: string): boolean {
  if (!haystack || !token) return false;
  if (token.length <= 4) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, "i").test(haystack);
  }
  return haystack.includes(token);
}

function resolveUSStateCode(textRaw: string, lat: number, lon: number): string | null {
  const s = (textRaw || "").toLowerCase();
  const matchers: Array<[string, string[]]> = [
    ["TX", ["texas", "houston", "corpus christi", "midland", "odessa", "permian", "eagle ford", "port arthur", "beaumont", "galveston", "meh"]],
    ["LA", ["louisiana", "baton rouge", "garyville", "lake charles", "st. james", "new orleans", "loop"]],
    ["OK", ["oklahoma", "cushing", "tulsa", "ponca"]],
    ["NM", ["new mexico", "nuevo mexico", "lea county", "eddy county", "hobbs"]],
    ["ND", ["north dakota", "dakota del norte", "bakken", "williston"]],
    ["WY", ["wyoming", "powder river", "casper", "guernsey"]],
    ["CO", ["colorado", "dj basin", "niobrara", "denver", "weld"]],
    ["MS", ["mississippi", "pascagoula"]],
    ["NY", ["new york", "nueva york", "nyh", "newark"]],
    ["NJ", ["new jersey", "linden", "bayway"]],
    ["PA", ["pennsylvania", "marcellus", "philadelphia", "trainer"]],
    ["IL", ["illinois", "chicago", "wood river", "patoka"]],
    ["CA", ["california", "los angeles", "long beach", "san francisco", "kern"]],
    ["FL", ["florida", "miami", "tampa", "port everglades", "jacksonville"]],
    ["WA", ["washington", "seattle", "anacortes", "ferndale"]],
    ["GA", ["georgia", "savannah", "atlanta"]],
    ["ME", ["maine", "portland, me"]],
    ["OR", ["oregon", "portland, or"]],
    ["AK", ["alaska", "valdez", "prudhoe"]],
    ["AL", ["alabama", "mobile, al"]],
    ["VA", ["virginia", "norfolk"]],
    ["MD", ["maryland", "baltimore"]],
    ["DE", ["delaware", "delaware city"]],
    ["OH", ["ohio", "toledo", "lima, oh"]],
    ["MI", ["michigan", "detroit"]],
    ["MN", ["minnesota", "clearbrook", "duluth"]],
    ["IN", ["indiana", "whiting"]],
    ["KY", ["kentucky", "catlettsburg"]],
    ["TN", ["tennessee", "memphis"]],
    ["NC", ["north carolina", "wilmington, nc"]],
    ["SC", ["south carolina", "charleston, sc"]],
    ["MA", ["massachusetts", "boston"]],
    ["CT", ["connecticut", "new haven"]],
  ];
  for (const [code, keys] of matchers) {
    if (keys.some((k) => hasToken(s, k))) return code;
  }
  if (isCoordInUS(lat, lon)) {
    const pt = usLatLonToXY(lat, lon);
    let best = "TX";
    let bestD = Infinity;
    for (const st of Object.values(FUELTRACK_GEO_MAPS.usStates)) {
      const d = Math.hypot(st.cx - pt.x, st.cy - pt.y);
      if (d < bestD) {
        bestD = d;
        best = st.code;
      }
    }
    return best;
  }
  return null;
}

function resolveCountryIso(textRaw: string, lat: number, lon: number): string {
  const s = (textRaw || "").toLowerCase();
  // Match explicit non-US sovereign countries and key maritime hubs BEFORE US states/fallback
  const nonUsMatchers: Array<[string, string[]]> = [
    ["CAN", ["canada", "canadá", "alberta", "hardisty", "edmonton", "burnaby", "montreal", "saint john", "canaport", "irving", "new brunswick", "halifax", "nova scotia", "toronto", "vancouver", "quebec", "sarnia", "ontario", "calgary", "saskatchewan"]],
    ["MEX", ["mexico", "méxico", "veracruz", "tuxpan", "coatzacoalcos", "dos bocas", "salina cruz", "manzanillo", "lazaro cardenas", "pajaritos"]],
    ["COL", ["colombia", "cartagena", "coveñas", "covenas", "barranquilla", "bogota", "buenaventura", "tumaco", "santa marta"]],
    ["NLD", ["netherlands", "paises bajos", "países bajos", "rotterdam", "amsterdam", "ara"]],
    ["GBR", ["united kingdom", "reino unido", "sullom voe", "brent", "london", "hound point", "uk", "milford haven", "fawley", "scapa flow"]],
    ["NOR", ["norway", "noruega", "mongstad", "sture", "ekofisk", "troll", "slagen"]],
    ["BRA", ["brazil", "brasil", "santos", "paranagua", "rio de janeiro", "buzios", "angra dos reis", "suape", "sao sebastiao"]],
    ["PAN", ["panama", "panamá", "balboa", "cristobal", "colon", "charco azul"]],
    ["ESP", ["spain", "españa", "algeciras", "bilbao", "barcelona", "cartagena, spain", "huelva", "tarragona"]],
    ["ARE", ["emirates", "emiratos", "fujairah", "dubai", "abu dhabi", "jebel ali", "ruwais"]],
    ["SAU", ["saudi", "arabia", "ras tanura", "yanbu", "juaymah", "jubail"]],
    ["OMN", ["oman", "omán", "mina al fahal", "sohar", "duqm"]],
    ["SGP", ["singapore", "singapur", "jurong"]],
    ["CHN", ["china", "shanghai", "qingdao", "ningbo", "zhoushan", "dalian", "tianjin", "guangzhou"]],
    ["JPN", ["japan", "japón", "tokyo", "yokohama", "chiba", "nagoya", "osaka"]],
    ["KOR", ["korea", "corea", "ulsan", "yeosu", "incheon", "busan", "daesan"]],
    ["IND", ["india", "jamnagar", "mumbai", "paradip", "vadinar", "chennai", "kochi"]],
    ["VEN", ["venezuela", "jose", "amuay", "maracaibo", "puerto la cruz"]],
    ["ARG", ["argentina", "bahia blanca", "vaca muerta", "buenos aires", "campana"]],
    ["CHL", ["chile", "quintero", "san vicente", "valparaiso", "mejillones"]],
    ["PER", ["peru", "perú", "callao", "talara", "pisco"]],
    ["NGA", ["nigeria", "bonny", "forcados", "qua iboe", "lagos", "escravos"]],
    ["FRA", ["france", "francia", "fos-sur-mer", "le havre", "marseille", "donges"]],
    ["DEU", ["germany", "alemania", "wilhelmshaven", "hamburg", "brunsbuttel"]],
    ["ITA", ["italy", "italia", "augusta", "trieste", "sarroch", "milazzo", "genoa"]],
    ["BEL", ["belgium", "bélgica", "antwerp", "amberes", "zeebrugge"]],
    ["QAT", ["qatar", "ras laffan", "mesaieed"]],
    ["KWT", ["kuwait", "mina al ahmadi", "shuaiba"]],
    ["IRQ", ["iraq", "basra", "al basrah", "khor al amaya"]],
    ["EGY", ["egypt", "egipto", "ain sukhna", "sidi kerir", "suez", "alexandria"]],
    ["AUS", ["australia", "kwinana", "geelong", "gladstone", "dampier"]],
    ["MYS", ["malaysia", "malasia", "pengerang", "port klang", "tanjung pelepas"]],
    ["IDN", ["indonesia", "cilacap", "balikpapan", "dumai", "jakarta"]],
    ["ECU", ["ecuador", "balao", "esmeraldas", "guayaquil"]],
    ["DOM", ["dominican", "república dominicana", "haina", "caucedo"]],
    ["TUR", ["turkey", "türkiye", "turquía", "ceyhan", "izmir", "aliaga"]],
    ["GRC", ["greece", "grecia", "piraeus", "agii theodori", "elefsis"]],
    ["ZAF", ["south africa", "sudáfrica", "durban", "cape town", "saldanha"]],
    ["TTO", ["trinidad", "point fortin", "pointe-a-pierre"]],
    ["PRT", ["portugal", "sines", "leixoes"]],
    ["SWE", ["sweden", "suecia", "gothenburg", "lysekil"]],
    ["POL", ["poland", "polonia", "gdansk"]],
    ["IRL", ["ireland", "irlanda", "whiddy", "dublin"]],
  ];
  for (const [iso, keys] of nonUsMatchers) {
    if (keys.some((k) => hasToken(s, k))) return iso;
  }

  for (const ct of Object.values(FUELTRACK_GEO_MAPS.worldCountries)) {
    if (ct.id === "USA") continue;
    if (ct.name.length > 3 && hasToken(s, ct.name.toLowerCase())) {
      return ct.id;
    }
  }

  const usTokens = [
    "united states", "ee.uu", "estados unidos", "usa", "u.s.",
    "texas", "louisiana", "oklahoma", "new york", "california", "florida",
    "houston", "cushing", "padd", "eagle ford", "permian", "bakken",
    "north dakota", "new mexico", "wyoming", "colorado", "mississippi",
    "new jersey", "pennsylvania", "illinois", "washington", "georgia",
    "alabama", "alaska", "maine", "delaware", "virginia", "michigan", "ohio", "minnesota",
  ];
  if (usTokens.some((k) => hasToken(s, k))) return "USA";

  const pt = worldLatLonToXY(lat, lon);
  let bestIso = "USA";
  let bestD = Infinity;
  for (const ct of Object.values(FUELTRACK_GEO_MAPS.worldCountries)) {
    const d = Math.hypot(ct.cx - pt.x, ct.cy - pt.y);
    if (d < bestD) {
      bestD = d;
      bestIso = ct.id;
    }
  }
  return bestIso;
}

const InteractiveFreightMap: React.FC<InteractiveFreightMapProps> = ({
  originLat = 35.985,
  originLon = -96.767,
  destLat = 29.7604,
  destLon = -95.3698,
  originName = "Cushing Hub, Oklahoma",
  destName = "Houston Ship Channel, TX",
  originCountryOrState = "",
  destCountryOrState = "",
  incoterm = "FOB",
  transportMode = "auto",
  transportModeLabel = "Auto / Pipeline",
  distanceMiles = 445,
  distanceKm = 716,
  transitTime,
  landedPriceBbl,
  activeZoneId = "",
  onSelectDestination,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const svgRef = useRef<SVGSVGElement | null>(null);

  const origIso = useMemo(
    () => resolveCountryIso(`${originName} ${originCountryOrState}`, originLat, originLon),
    [originName, originCountryOrState, originLat, originLon]
  );
  const destIso = useMemo(
    () => resolveCountryIso(`${destName} ${destCountryOrState}`, destLat, destLon),
    [destName, destCountryOrState, destLat, destLon]
  );
  const bothInUS = useMemo(
    () => origIso === "USA" && destIso === "USA",
    [origIso, destIso]
  );

  const origStateCode = useMemo(
    () => (bothInUS ? resolveUSStateCode(`${originName} ${originCountryOrState}`, originLat, originLon) : null),
    [bothInUS, originName, originCountryOrState, originLat, originLon]
  );
  const destStateCode = useMemo(
    () => (bothInUS ? resolveUSStateCode(`${destName} ${destCountryOrState}`, destLat, destLon) : null),
    [bothInUS, destName, destCountryOrState, destLat, destLon]
  );

  const [scopeOverride, setScopeOverride] = useState<"auto" | "us" | "world">("auto");
  const effectiveScope: "us" | "world" = scopeOverride === "auto" ? (bothInUS ? "us" : "world") : scopeOverride;

  // Zoom & Pan State
  const [zoomScale, setZoomScale] = useState(1.0);
  const [panVx, setPanVx] = useState(0);
  const [panVy, setPanVy] = useState(0);
  const dragRef = useRef({ active: false, startX: 0, startY: 0, startVx: 0, startVy: 0, moved: false });

  // Interactive Land Selection State
  const [pendingTarget, setPendingTarget] = useState<PendingTarget | null>(null);
  const [oceanWarning, setOceanWarning] = useState(false);

  // Auto-reset scope override cleanly when origin/dest change significantly
  useEffect(() => {
    setScopeOverride("auto");
    setPendingTarget(null);
    setOceanWarning(false);
    setZoomScale(1.0);
    setPanVx(0);
    setPanVy(0);
  }, [origIso, destIso, destName]);

  const applyZoom = (nextScale: number, focusX = 280, focusY = 170) => {
    const clamped = Math.max(1.0, Math.min(3.5, nextScale));
    if (clamped <= 1.02) {
      setZoomScale(1.0);
      setPanVx(0);
      setPanVy(0);
      return;
    }
    const newW = 560 / clamped;
    const newH = 340 / clamped;
    const curW = 560 / zoomScale;
    const curH = 340 / zoomScale;
    const ratioX = (focusX - panVx) / curW;
    const ratioY = (focusY - panVy) / curH;
    setPanVx(Math.max(0, Math.min(560 - newW, focusX - ratioX * newW)));
    setPanVy(Math.max(0, Math.min(340 - newH, focusY - ratioY * newH)));
    setZoomScale(clamped);
  };

  const viewBoxStr = `${panVx.toFixed(1)} ${panVy.toFixed(1)} ${(560 / zoomScale).toFixed(1)} ${(340 / zoomScale).toFixed(1)}`;

  const handleSvgWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    const curW = 560 / zoomScale;
    const curH = 340 / zoomScale;
    const fx = panVx + ((e.clientX - rect.left) / rect.width) * curW;
    const fy = panVy + ((e.clientY - rect.top) / rect.height) * curH;
    const delta = e.deltaY < 0 ? 1.22 : 1 / 1.22;
    applyZoom(zoomScale * delta, fx, fy);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startVx: panVx,
      startVy: panVy,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
    }
    if (zoomScale > 1.0 && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const curW = 560 / zoomScale;
      const curH = 340 / zoomScale;
      setPanVx(Math.max(0, Math.min(560 - curW, dragRef.current.startVx - (dx / rect.width) * curW)));
      setPanVy(Math.max(0, Math.min(340 - curH, dragRef.current.startVy - (dy / rect.height) * curH)));
    }
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleBackgroundClick = () => {
    if (dragRef.current.moved) return;
    setPendingTarget(null);
    setOceanWarning(true);
    window.setTimeout(() => setOceanWarning(false), 2800);
  };

  const confirmPendingTarget = () => {
    if (!pendingTarget) return;
    onSelectDestination({
      destinationName: pendingTarget.destName,
      zoneId: pendingTarget.zoneId,
      suggestedMode: pendingTarget.suggestedMode,
    });
    setPendingTarget(null);
  };

  // Compute route arc geometry
  const arcGeometry = useMemo(() => {
    let p1 = effectiveScope === "us" ? usLatLonToXY(originLat, originLon) : worldLatLonToXY(originLat, originLon);
    let p2 = effectiveScope === "us" ? usLatLonToXY(destLat, destLon) : worldLatLonToXY(destLat, destLon);
    if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 14) {
      p1 = { x: p1.x - 12, y: p1.y - 6 };
      p2 = { x: p2.x + 12, y: p2.y + 6 };
    }
    const span = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const midX = (p1.x + p2.x) / 2;
    const midY = Math.max(20, Math.min(p1.y, p2.y) - Math.max(18, Math.min(72, span * 0.24)));
    const bx = Math.max(85, Math.min(475, 0.25 * p1.x + 0.5 * midX + 0.25 * p2.x));
    const by = Math.max(28, Math.min(305, 0.25 * p1.y + 0.5 * midY + 0.25 * p2.y - 16));
    return { p1, p2, midX, midY, bx, by };
  }, [effectiveScope, originLat, originLon, destLat, destLon]);

  const effectiveMiles = Math.max(8, Number(distanceMiles) || 0);
  const effectiveKm = Number(distanceKm) || effectiveMiles * 1.60934;
  const distNm = Math.round(effectiveKm / 1.852);
  const isSameState = Boolean(bothInUS && origStateCode && destStateCode && origStateCode === destStateCode);

  const fillDefault = darkMode ? "#1E293B" : "#E2E8F0";
  const strokeDefault = darkMode ? "#334155" : "#FFFFFF";
  const fillOrigin = "#10B981";
  const fillDest = "#DC2626";
  const fillPending = "#F59E0B";

  return (
    <div
      className={`rounded-2xl border overflow-hidden shadow-[0_4px_20px_rgba(13,29,58,0.04)] flex flex-col ${
        darkMode ? "bg-gray-900 border-gray-700" : "bg-white border-[#EAECEF]"
      }`}
    >
      {/* Top Map Toolbar + Land Confirmation Banner */}
      <div
        className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2.5 ${
          darkMode ? "bg-gray-900 border-gray-700" : "bg-slate-50/70 border-[#EAECEF]"
        }`}
      >
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-red-600/12 text-red-600 dark:text-red-400 flex items-center justify-center">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <div className={`text-xs font-extrabold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
              {isEn ? "Interactive Freight & Route Cartography" : "Cartografía Interactiva de Flete & Ruta"}
            </div>
            <div className={`text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {isEn
                ? "Click any inland state or country to change the delivery destination"
                : "Haz clic en cualquier estado o país en tierra firme para cambiar el destino de envío"}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className={`inline-flex p-0.5 rounded-lg border text-[11px] font-bold ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-slate-200"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setScopeOverride("us");
                applyZoom(1.0);
              }}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                effectiveScope === "us"
                  ? "bg-[#0D1D3A] dark:bg-red-600 text-white"
                  : darkMode
                  ? "text-gray-300 hover:text-white"
                  : "text-[#646E82] hover:text-[#0D1D3A]"
              }`}
            >
              {isEn ? "U.S. (50 States)" : "EE.UU. (50 Estados)"}
            </button>
            <button
              type="button"
              onClick={() => {
                setScopeOverride("world");
                applyZoom(1.0);
              }}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer flex items-center gap-1 ${
                effectiveScope === "world"
                  ? "bg-[#0D1D3A] dark:bg-red-600 text-white"
                  : darkMode
                  ? "text-gray-300 hover:text-white"
                  : "text-[#646E82] hover:text-[#0D1D3A]"
              }`}
            >
              <Globe2 className="w-3 h-3" />
              <span>{isEn ? "World Map" : "Mapa Mundial"}</span>
            </button>
          </div>

          <div
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg border text-[11px] font-mono ${
              darkMode ? "bg-gray-800 border-gray-700 text-gray-200" : "bg-white border-slate-200 text-[#0D1D3A]"
            }`}
          >
            <button
              type="button"
              onClick={() => applyZoom(zoomScale * 1.3)}
              title={isEn ? "Zoom in" : "Acercar"}
              className="p-1 hover:text-red-600 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <span className="px-1 font-bold">{zoomScale.toFixed(1)}x</span>
            <button
              type="button"
              onClick={() => applyZoom(zoomScale / 1.3)}
              title={isEn ? "Zoom out" : "Alejar"}
              className="p-1 hover:text-red-600 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyZoom(1.0)}
              title={isEn ? "Reset framing" : "Reiniciar encuadre"}
              className="p-1 hover:text-red-600 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Inline Feedback Banners (Ocean warning or Pending Land Confirmation) */}
      {oceanWarning && (
        <div className="px-4 py-2 bg-red-600/10 border-b border-red-600/30 text-red-600 dark:text-red-400 text-xs font-semibold flex items-center gap-2">
          <Anchor className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isEn
              ? "Open maritime area: select an inland state or country to quote logistics delivery."
              : "Área marítima abierta: selecciona un estado o país en tierra firme para cotizar entrega logística."}
          </span>
        </div>
      )}

      {pendingTarget && (
        <div
          className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
            darkMode ? "bg-amber-500/10 border-amber-500/30 text-amber-200" : "bg-amber-50 border-amber-200 text-amber-900"
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            <MapPin className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              {isEn ? "Destination selected on map:" : "Destino seleccionado en mapa:"}{" "}
              <strong>{pendingTarget.destName}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={confirmPendingTarget}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isEn ? "Confirm & Recalculate Route" : "Confirmar y Recalcular Ruta"}</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingTarget(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-current/25 font-semibold cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>{isEn ? "Cancel" : "Cancelar"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Interactive Cartography SVG */}
      <div
        className={`relative w-full aspect-[560/295] min-h-[250px] max-h-[380px] select-none ${
          darkMode ? "bg-[#0B1220]" : "bg-[#F1F5F9]"
        }`}
      >
        <svg
          ref={svgRef}
          viewBox={viewBoxStr}
          className={`w-full h-full ${zoomScale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"}`}
          onWheel={handleSvgWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onClick={handleBackgroundClick}
        >
          {/* Cartographic Coordinate Grid */}
          <g
            stroke={darkMode ? "rgba(148,163,184,0.08)" : "rgba(100,116,139,0.14)"}
            strokeWidth="0.7"
            strokeDasharray="3 3"
          >
            <line x1="0" y1="85" x2="560" y2="85" />
            <line x1="0" y1="170" x2="560" y2="170" />
            <line x1="0" y1="255" x2="560" y2="255" />
            <line x1="140" y1="0" x2="140" y2="340" />
            <line x1="280" y1="0" x2="280" y2="340" />
            <line x1="420" y1="0" x2="420" y2="340" />
          </g>

          {/* Sovereign Land Polygons */}
          {effectiveScope === "us" ? (
            <g>
              {Object.values(FUELTRACK_GEO_MAPS.usStates).map((st) => {
                const isOrig = st.code === origStateCode;
                const isDest = st.code === destStateCode;
                const isPend = pendingTarget?.codeOrIso === st.code;
                const fill = isPend ? fillPending : isDest ? fillDest : isOrig ? fillOrigin : fillDefault;
                const fillOpacity = isPend || isDest || isOrig ? 0.85 : 1;
                return (
                  <path
                    key={st.code}
                    d={st.d}
                    fill={fill}
                    fillOpacity={fillOpacity}
                    stroke={isPend ? "#B45309" : strokeDefault}
                    strokeWidth={isPend || isDest || isOrig ? 1.1 : 0.65}
                    className="transition-colors duration-150 hover:opacity-85 cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (dragRef.current.moved) return;
                      setOceanWarning(false);
                      setPendingTarget({
                        destName: `${st.name}, USA`,
                        zoneId: "US_NATIONAL_ALL",
                        suggestedMode: "pipeline",
                        codeOrIso: st.code,
                      });
                    }}
                  >
                    <title>{`${st.name} (${st.code}) — Clic para seleccionar destino`}</title>
                  </path>
                );
              })}
              {Object.values(FUELTRACK_GEO_MAPS.usStates)
                .filter((st) => st.code === origStateCode || st.code === destStateCode || KEY_HUB_STATES.has(st.code))
                .map((st) => {
                  const hi = st.code === origStateCode || st.code === destStateCode;
                  return (
                    <text
                      key={`lbl-${st.code}`}
                      x={st.cx}
                      y={st.cy + 3}
                      fill={hi ? "#FFFFFF" : darkMode ? "rgba(148,163,184,0.75)" : "#475569"}
                      fontSize={hi ? 9.5 : 7}
                      fontWeight={hi ? 800 : 600}
                      fontFamily="monospace"
                      textAnchor="middle"
                      pointerEvents="none"
                    >
                      {st.code}
                    </text>
                  );
                })}
            </g>
          ) : (
            <g>
              {Object.values(FUELTRACK_GEO_MAPS.worldCountries).map((ct) => {
                const isOrig = ct.id === origIso;
                const isDest = ct.id === destIso;
                const isPend = pendingTarget?.codeOrIso === ct.id;
                const fill = isPend ? fillPending : isDest ? fillDest : isOrig ? fillOrigin : fillDefault;
                const fillOpacity = isPend || isDest || isOrig ? 0.85 : 1;
                return (
                  <path
                    key={ct.id}
                    d={ct.d}
                    fill={fill}
                    fillOpacity={fillOpacity}
                    stroke={isPend ? "#B45309" : strokeDefault}
                    strokeWidth={isPend || isDest || isOrig ? 0.9 : 0.45}
                    className="transition-colors duration-150 hover:opacity-85 cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (dragRef.current.moved) return;
                      setOceanWarning(false);
                      setPendingTarget({
                        destName: ct.name,
                        zoneId: ct.id === "USA" ? "HOUSTON_USGC" : "GLOBAL_PORT",
                        suggestedMode: ct.id === "USA" ? "pipeline" : "ocean_tanker",
                        codeOrIso: ct.id,
                      });
                    }}
                  >
                    <title>{`${ct.name} (${ct.id}) — Clic para seleccionar destino`}</title>
                  </path>
                );
              })}
            </g>
          )}

          {/* Geodesic Route Arc */}
          <path
            d={`M ${arcGeometry.p1.x} ${arcGeometry.p1.y} Q ${arcGeometry.midX} ${arcGeometry.midY} ${arcGeometry.p2.x} ${arcGeometry.p2.y}`}
            fill="none"
            stroke="rgba(220, 38, 38, 0.25)"
            strokeWidth="6"
            strokeLinecap="round"
            pointerEvents="none"
          />
          <path
            d={`M ${arcGeometry.p1.x} ${arcGeometry.p1.y} Q ${arcGeometry.midX} ${arcGeometry.midY} ${arcGeometry.p2.x} ${arcGeometry.p2.y}`}
            fill="none"
            stroke="#DC2626"
            strokeWidth="2.4"
            strokeDasharray="6 4"
            strokeLinecap="round"
            pointerEvents="none"
          >
            <animate attributeName="stroke-dashoffset" from="20" to="0" dur="1.6s" repeatCount="indefinite" />
          </path>

          {/* Origin Marker (Emerald) */}
          <circle cx={arcGeometry.p1.x} cy={arcGeometry.p1.y} r="9" fill="rgba(16,185,129,0.25)" pointerEvents="none" />
          <circle
            cx={arcGeometry.p1.x}
            cy={arcGeometry.p1.y}
            r="5"
            fill="#10B981"
            stroke="#FFFFFF"
            strokeWidth="1.6"
            pointerEvents="none"
          />

          {/* Destination Marker (HSO Crimson) */}
          <circle cx={arcGeometry.p2.x} cy={arcGeometry.p2.y} r="10" fill="rgba(220,38,38,0.28)" pointerEvents="none" />
          <circle
            cx={arcGeometry.p2.x}
            cy={arcGeometry.p2.y}
            r="5.5"
            fill="#DC2626"
            stroke="#FFFFFF"
            strokeWidth="1.6"
            pointerEvents="none"
          />

          {/* Distance Tag Pill */}
          <g transform={`translate(${arcGeometry.bx}, ${arcGeometry.by})`} pointerEvents="none">
            <rect
              x="-72"
              y="-13"
              width="144"
              height="24"
              rx="6"
              fill={darkMode ? "rgba(15,23,42,0.92)" : "rgba(13,29,58,0.92)"}
              stroke="#10B981"
              strokeWidth="1.2"
            />
            <text
              x="0"
              y="3"
              fill="#FFFFFF"
              fontSize="9.5"
              fontWeight="800"
              fontFamily="monospace"
              textAnchor="middle"
            >
              {effectiveScope === "us"
                ? `${isSameState && origStateCode ? origStateCode : `${origStateCode || "US"}→${destStateCode || "US"}`}: ${effectiveMiles.toFixed(0)} MI`
                : `${origIso}→${destIso}: ${effectiveMiles.toFixed(0)} MI (${distNm} NM)`}
            </text>
          </g>
        </svg>

        {/* Bottom-Left Color Legend */}
        <div
          className={`absolute bottom-2.5 left-2.5 px-2.5 py-1.5 rounded-lg border text-[10px] font-semibold flex items-center gap-3 backdrop-blur-sm ${
            darkMode ? "bg-gray-900/85 border-gray-700 text-gray-200" : "bg-white/90 border-slate-200 text-[#0D1D3A]"
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> {isEn ? "Origin" : "Origen"}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600" /> {isEn ? "Destination" : "Destino"}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> {isEn ? "Selection" : "Selección"}
          </span>
        </div>

        {/* Same-State Auto Zoom helper */}
        {effectiveScope === "us" && isSameState && origStateCode && FUELTRACK_GEO_MAPS.usStates[origStateCode]?.bbox && (
          <button
            type="button"
            onClick={() => {
              const bb = FUELTRACK_GEO_MAPS.usStates[origStateCode].bbox!;
              const cx = (bb[0] + bb[2]) / 2;
              const cy = (bb[1] + bb[3]) / 2;
              applyZoom(zoomScale > 1.5 ? 1.0 : 2.6, cx, cy);
            }}
            className="absolute bottom-2.5 right-2.5 px-2.5 py-1.5 rounded-lg bg-[#0D1D3A]/90 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer hover:bg-red-600 transition-colors"
          >
            <Maximize2 className="w-3 h-3" />
            <span>
              {zoomScale > 1.5
                ? isEn
                  ? "View Full U.S."
                  : "Ver EE.UU. Completo"
                : isEn
                ? `Focus ${origStateCode}`
                : `Enfocar ${origStateCode}`}
            </span>
          </button>
        )}
      </div>

      {/* Dispatch Schematic Flow Bar (Origin -> Carrier + Miles -> Destination + Landed Avg) */}
      <div
        className={`p-3.5 border-t grid grid-cols-1 md:grid-cols-3 gap-3 items-center text-xs ${
          darkMode ? "bg-gray-800/60 border-gray-700" : "bg-slate-50/70 border-[#EAECEF]"
        }`}
      >
        <div className="flex items-start gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-extrabold shrink-0">
            {isEn ? "ORIGIN" : "ORIGEN"}
          </span>
          <div className="min-w-0">
            <div className={`font-bold truncate ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>{originName}</div>
            <div className={`text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {isEn ? "Incoterm Point" : "Punto Incoterm"} [{incoterm}]
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 text-center">
          <div className="p-2 rounded-xl bg-red-600/10 text-red-600 dark:text-red-400">
            {transportMode === "ocean_tanker" || transportMode === "marine_barge" ? (
              <Ship className="w-4 h-4" />
            ) : transportMode === "truck" ? (
              <Truck className="w-4 h-4" />
            ) : (
              <Navigation className="w-4 h-4" />
            )}
          </div>
          <div className="tabular-nums">
            <div className={`font-extrabold text-[11px] ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
              {effectiveMiles.toFixed(1)} mi &bull; {effectiveKm.toFixed(0)} km
            </div>
            <div className={`text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {transportModeLabel} &bull; {transitTime || (isEn ? "1.4 days" : "1.4 días")}
            </div>
          </div>
        </div>

        <div className="flex items-start justify-between md:justify-end gap-2 min-w-0">
          <div className="min-w-0 md:text-right">
            <div className={`font-bold truncate ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>{destName}</div>
            <div className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {landedPriceBbl !== undefined
                ? `${isEn ? "Avg." : "Prom."} $${landedPriceBbl.toFixed(2)} /bbl`
                : isEn
                ? "Selected Destination"
                : "Destino Seleccionado"}
            </div>
          </div>
          <span className="px-2 py-0.5 rounded bg-red-600/15 text-red-600 dark:text-red-400 text-[10px] font-extrabold shrink-0">
            {isEn ? "DEST." : "DESTINO"}
          </span>
        </div>
      </div>

      {/* Quick Global Logistic Corridors Pills */}
      <div
        className={`px-4 py-2.5 border-t flex flex-wrap items-center gap-1.5 ${
          darkMode ? "bg-gray-900/60 border-gray-700" : "bg-white border-[#EAECEF]"
        }`}
      >
        <span className={`text-[10px] font-bold uppercase tracking-wider mr-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
          {isEn ? "Quick Corridors:" : "Corredores Rápidos:"}
        </span>
        {QUICK_CORRIDORS.map((c) => {
          const destLower = destName.toLowerCase();
          const isMatched =
            (activeZoneId === c.selection.zoneId && c.matchTokens.some((t) => hasToken(destLower, t))) ||
            c.matchTokens.some((t) => hasToken(destLower, t));
          return (
          <button
            key={c.label}
            type="button"
            onClick={() => onSelectDestination(c.selection)}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
              isMatched
                ? "border-red-600 bg-red-600/10 text-red-600 dark:text-red-400"
                : darkMode
                ? "border-gray-700 bg-gray-800 text-gray-300 hover:border-red-500/50"
                : "border-slate-200 bg-slate-50 text-[#0D1D3A] hover:border-red-300"
            }`}
          >
            {c.label}
          </button>
          );
        })}
      </div>
    </div>
  );
};

export default InteractiveFreightMap;
