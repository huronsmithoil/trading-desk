import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Anchor,
  ArrowLeft,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Droplets,
  Info,
  Layers,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Star,
  Truck,
} from "lucide-react";
import InteractivePriceChart from "./InteractivePriceChart";
import PhysicalIncotermFlow from "./PhysicalIncotermFlow";
import {
  ChartTimeframe,
  LiveCandleTick,
  MarketItem,
  OhlcvResponse,
  QuoteIncoterm,
  QuotePreviewResponse,
  ShippingDestination,
  ShippingEstimateResponse,
  ShippingTransportMode,
  estimateFuelTrackShipping,
  fetchMarketOhlcv,
  fetchShippingDestinations,
  formatChangePct,
  formatMarketPrice,
  openMarketStream,
  previewFuelTrackQuote,
} from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useMarketFavorites } from "../../hooks/useMarketFavorites";

interface CommodityWorkspacePanelProps {
  asset: MarketItem;
  allItems: MarketItem[];
  defaultTab?: "shipping" | "papers";
  onBack: () => void;
  onSelectAsset: (item: MarketItem) => void;
  onOpenInHome: (item: MarketItem) => void;
}

const WORKSPACE_TIMEFRAMES: ChartTimeframe[] = ["1W", "1M", "3M", "6M", "1Y", "ALL"];
const INCOTERMS: QuoteIncoterm[] = ["FOB", "CIF", "CFR", "DAP", "DDP", "FCA", "EXW"];
const TRANSPORT_MODES: { value: ShippingTransportMode; label: string }[] = [
  { value: "AUTO", label: "Auto (Óptimo FuelTrack)" },
  { value: "MARITIME", label: "Buque Tanque Marítimo" },
  { value: "PIPELINE", label: "Oleoducto / Gasoducto" },
  { value: "BARGE", label: "Barcaza Fluvial / Costera" },
  { value: "RAIL", label: "Ferrocarril (Railcar)" },
  { value: "TRUCK", label: "Camión Cisterna (Rack)" },
];

const FALLBACK_DESTINATIONS: ShippingDestination[] = [
  { key: "HOUSTON_TX", name: "Houston Ship Channel, Texas, US", country: "United States", region: "US Gulf Coast (PADD 3)" },
  { key: "NEW_ORLEANS_LA", name: "Port of South Louisiana / New Orleans, US", country: "United States", region: "US Gulf Coast (LOOP)" },
  { key: "ROTTERDAM_NL", name: "Port of Rotterdam (ARA Hub), Netherlands", country: "Netherlands", region: "Northwest Europe" },
  { key: "SINGAPORE_SG", name: "Port of Singapore (Jurong Hub), Singapore", country: "Singapore", region: "Asia-Pacific" },
  { key: "CARTAGENA_CO", name: "Puerto de Cartagena / Mamonal, Colombia", country: "Colombia", region: "Caribbean / Andean" },
];

const CommodityWorkspacePanel: React.FC<CommodityWorkspacePanelProps> = ({
  asset,
  allItems,
  defaultTab = "shipping",
  onBack,
  onSelectAsset,
  onOpenInHome,
}) => {
  const { darkMode } = useTheme();
  const { isFavorite, toggleFavorite } = useMarketFavorites();

  // Chart + live SSE state
  const [tf, setTf] = useState<ChartTimeframe>("1M");
  const [ohlcv, setOhlcv] = useState<OhlcvResponse | null>(null);
  const [liveTick, setLiveTick] = useState<LiveCandleTick | null>(null);
  const [loadingChart, setLoadingChart] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  // Workspace mode switcher: full 4-step Incoterms + Map flow vs Velas + Papers
  const [workspaceView, setWorkspaceView] = useState<"shipping" | "papers">(
    asset.is_physical_eligible && defaultTab === "shipping" ? "shipping" : "papers"
  );

  // Dual quoting workspace tab (inside Velas view)
  const [quoteTab, setQuoteTab] = useState<"shipping" | "papers">(
    asset.is_physical_eligible ? defaultTab : "papers"
  );

  // Physical shipping average-price calculator state
  const [destinations, setDestinations] = useState<ShippingDestination[]>(FALLBACK_DESTINATIONS);
  const [destinationKey, setDestinationKey] = useState("HOUSTON_TX");
  const [incoterm, setIncoterm] = useState<QuoteIncoterm>("CIF");
  const [transportMode, setTransportMode] = useState<ShippingTransportMode>("AUTO");
  const [shippingQty, setShippingQty] = useState(asset.unit.toLowerCase().includes("gal") ? "42000" : "1000");
  const [shippingLoading, setShippingLoading] = useState(false);
  const [shippingError, setShippingError] = useState("");
  const [shippingResult, setShippingResult] = useState<ShippingEstimateResponse | null>(null);

  // Digital papers quoting state
  const [paperSide, setPaperSide] = useState<"buy" | "sell">("buy");
  const [paperQty, setPaperQty] = useState("100");
  const [paperLoading, setPaperLoading] = useState(false);
  const [paperError, setPaperError] = useState("");
  const [paperResult, setPaperResult] = useState<QuotePreviewResponse | null>(null);

  useEffect(() => {
    const initialMode = asset.is_physical_eligible && defaultTab === "shipping" ? "shipping" : "papers";
    setWorkspaceView(initialMode);
    setQuoteTab(asset.is_physical_eligible ? defaultTab : "papers");
    setShippingQty(asset.unit.toLowerCase().includes("gal") ? "42000" : "1000");
    setShippingResult(null);
    setShippingError("");
    setPaperResult(null);
    setPaperError("");
  }, [asset.symbol, asset.is_physical_eligible, asset.unit, defaultTab]);

  useEffect(() => {
    let active = true;
    fetchShippingDestinations()
      .then((rows) => {
        if (active && Array.isArray(rows) && rows.length > 0) {
          setDestinations(rows);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setOhlcv(null);
    setLiveTick(null);
    setLoadingChart(true);

    fetchMarketOhlcv(asset.symbol, tf, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setOhlcv(res);
      })
      .catch((err) => {
        if (!controller.signal.aborted && err?.name !== "CanceledError") {
          setOhlcv(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingChart(false);
      });

    return () => {
      controller.abort();
    };
  }, [asset.symbol, tf, refreshTick]);

  useEffect(() => {
    const close = openMarketStream(asset.symbol, (tick) => setLiveTick(tick));
    return close;
  }, [asset.symbol, tf]);

  const periodStats = useMemo(() => {
    const pts = ohlcv?.points || [];
    if (!pts.length) return null;
    const high = Math.max(...pts.map((p) => p.high));
    const low = Math.min(...pts.map((p) => p.low));
    const ret = ohlcv?.change_pct ?? null;
    return { high, low, ret, count: pts.length, start: pts[0].date, end: pts[pts.length - 1].date };
  }, [ohlcv]);

  const handleCalculateShippingAvg = async (e: React.FormEvent) => {
    e.preventDefault();
    setShippingError("");
    const parsed = Number(shippingQty);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setShippingError("Ingresa un volumen válido mayor a 0.");
      return;
    }
    setShippingLoading(true);
    try {
      const res = await estimateFuelTrackShipping({
        symbol: asset.symbol,
        quantity: parsed,
        incoterm,
        transport_mode: transportMode,
        destination_key: destinationKey,
      });
      setShippingResult(res);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "No se pudo calcular el precio promedio de envío con FuelTrack.";
      setShippingError(msg);
    } finally {
      setShippingLoading(false);
    }
  };

  const handleCalculatePaperQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaperError("");
    const parsed = Number(paperQty);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setPaperError("Ingresa una cantidad válida mayor a 0.");
      return;
    }
    setPaperLoading(true);
    try {
      const res = await previewFuelTrackQuote({
        symbol: asset.symbol,
        market_mode: "digital",
        side: paperSide,
        quantity: parsed,
      });
      setPaperResult(res);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "No se pudo generar la cotización Paper en FuelTrack.";
      setPaperError(msg);
    } finally {
      setPaperLoading(false);
    }
  };

  const displayPrice = liveTick?.last_candle?.close ?? asset.price ?? ohlcv?.latest_price ?? null;
  const fav = isFavorite(asset.symbol);
  const dailyPos = (asset.change_pct ?? 0) >= 0;

  return (
    <motion.div
      key={asset.symbol}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex flex-col gap-4 w-full"
    >
      {/* Top Isolation Navigation & Commodity Switcher Bar */}
      <div
        className={`p-4 rounded-2xl border shadow-[0_4px_18px_rgba(0,0,0,0.03)] flex flex-wrap items-center justify-between gap-3 ${
          darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              darkMode
                ? "bg-gray-900 border-gray-700 text-gray-100 hover:bg-gray-700"
                : "bg-slate-50 border-[#EAECEF] text-[#0D1D3A] hover:bg-slate-100"
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver al Catálogo</span>
          </button>

          <button
            type="button"
            onClick={(e) => toggleFavorite(asset.symbol, e)}
            title={fav ? "Quitar de favoritos" : "Agregar a Watchlist"}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              darkMode ? "border-gray-700 hover:bg-gray-700" : "border-[#EAECEF] hover:bg-slate-50"
            }`}
          >
            <Star className={`w-4 h-4 ${fav ? "fill-amber-400 text-amber-500" : "text-slate-400"}`} />
          </button>

          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
              asset.is_physical_eligible
                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                : darkMode
                ? "bg-gray-700 text-gray-300"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {asset.is_physical_eligible ? "Físico Elegible + Digital Papers" : "Mercado Digital / Papers"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allItems.length > 1 && (
            <select
              aria-label="Cambiar commodity aislado"
              value={asset.symbol}
              onChange={(e) => {
                const found = allItems.find((x) => x.symbol === e.target.value);
                if (found) onSelectAsset(found);
              }}
              className={`max-w-[260px] px-3 py-1.5 text-xs font-semibold rounded-xl border focus:outline-none focus:ring-2 focus:ring-red-500/35 ${
                darkMode
                  ? "bg-gray-900 border-gray-700 text-gray-100"
                  : "bg-slate-50 border-[#EAECEF] text-[#0D1D3A]"
              }`}
            >
              {allItems.map((it) => (
                <option key={it.symbol} value={it.symbol}>
                  {it.symbol} — {it.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => onOpenInHome(asset)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D1D3A] hover:bg-[#152c54] dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <span>Abrir en Home</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Top-Level Mode Switcher: Full Physical Incoterms + Map Flow vs Velas & Papers */}
      <div
        className={`p-2 rounded-2xl border flex flex-wrap items-center justify-between gap-2 ${
          darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWorkspaceView("shipping")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
              workspaceView === "shipping"
                ? "bg-emerald-600 text-white shadow-xs"
                : darkMode
                ? "text-gray-300 hover:bg-gray-700"
                : "text-[#0D1D3A] hover:bg-slate-100"
            }`}
          >
            <Anchor className="w-3.5 h-3.5" />
            <span>Envío Físico · Incoterms 2020 &amp; Mapa Interactivo</span>
          </button>

          <button
            type="button"
            onClick={() => setWorkspaceView("papers")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
              workspaceView === "papers"
                ? "bg-[#0D1D3A] dark:bg-red-600 text-white shadow-xs"
                : darkMode
                ? "text-gray-300 hover:bg-gray-700"
                : "text-[#0D1D3A] hover:bg-slate-100"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Gráfico de Velas &amp; Cotización Papers</span>
          </button>
        </div>

        <div className={`px-3 text-[11px] font-semibold ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
          {asset.symbol} &bull; {formatMarketPrice(displayPrice, asset.unit)} {asset.unit}
        </div>
      </div>

      {workspaceView === "shipping" ? (
        <PhysicalIncotermFlow
          asset={asset}
          onSwitchToPapers={() => {
            setQuoteTab("papers");
            setWorkspaceView("papers");
          }}
        />
      ) : (
      /* Main Percentage Workspace: 62% Full Candlestick Terminal + 38% Dual Quoting Engine */
      <div className="w-full flex flex-col xl:flex-row gap-4 items-stretch">
        {/* LEFT (62%): Isolated Full Candlestick & Indicator Terminal */}
        <div
          className={`w-full xl:w-[62%] p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col justify-between gap-4 ${
            darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-red-600/10 text-red-600 dark:text-red-400">
                  {asset.symbol}
                </span>
                <h2 className={`text-base sm:text-xl font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                  {asset.name}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
                <span className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                  {formatMarketPrice(displayPrice, asset.unit)}
                </span>
                <span className={`text-xs font-medium ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                  {asset.unit}
                </span>
                <span
                  className={`text-xs px-2.5 py-0.5 rounded-full font-bold tabular-nums ${
                    asset.change_pct === null
                      ? "bg-slate-100 text-slate-500 dark:bg-gray-700 dark:text-gray-300"
                      : dailyPos
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400"
                      : "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400"
                  }`}
                >
                  {formatChangePct(asset.change_pct)} &bull; Sesión
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {WORKSPACE_TIMEFRAMES.map((range) => (
                  <button
                    key={range}
                    type="button"
                    onClick={() => setTf(range)}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      tf === range
                        ? "bg-red-600 text-white"
                        : darkMode
                        ? "text-gray-300 hover:bg-gray-700"
                        : "text-[#646E82] hover:bg-slate-100"
                    }`}
                  >
                    {range}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setRefreshTick((v) => v + 1)}
                title="Recargar histórico FuelTrack"
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  darkMode ? "border-gray-700 text-gray-300 hover:bg-gray-700" : "border-[#EAECEF] text-[#646E82] hover:bg-slate-50"
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingChart ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {loadingChart ? (
              [0, 1, 2].map((i) => <div key={i} className="h-12 rounded-xl hso-skeleton" />)
            ) : (
              <>
                <div className={`px-3.5 py-2 rounded-xl border ${darkMode ? "bg-gray-900/40 border-gray-700" : "bg-slate-50/80 border-[#EAECEF]"}`}>
                  <div className={`text-[10px] font-semibold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    Period High ({tf})
                  </div>
                  <div className={`text-sm font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                    {periodStats ? formatMarketPrice(periodStats.high, asset.unit) : "—"}
                  </div>
                </div>
                <div className={`px-3.5 py-2 rounded-xl border ${darkMode ? "bg-gray-900/40 border-gray-700" : "bg-slate-50/80 border-[#EAECEF]"}`}>
                  <div className={`text-[10px] font-semibold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    Period Low ({tf})
                  </div>
                  <div className={`text-sm font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                    {periodStats ? formatMarketPrice(periodStats.low, asset.unit) : "—"}
                  </div>
                </div>
                <div className={`px-3.5 py-2 rounded-xl border ${darkMode ? "bg-gray-900/40 border-gray-700" : "bg-slate-50/80 border-[#EAECEF]"}`}>
                  <div className={`text-[10px] font-semibold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    Retorno ({tf})
                  </div>
                  <div
                    className={`text-sm font-bold tabular-nums ${
                      !periodStats || periodStats.ret === null
                        ? "text-gray-400"
                        : periodStats.ret >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {formatChangePct(periodStats?.ret)}
                  </div>
                </div>
              </>
            )}
          </div>

          <InteractivePriceChart
            symbol={asset.symbol}
            timeframe={tf}
            points={ohlcv?.points || []}
            loading={loadingChart}
            heightClassName="h-[46vh] min-h-[340px] max-h-[520px]"
            unit={asset.unit}
            accentPositive={(periodStats?.ret ?? asset.change_pct ?? 0) >= 0}
            sox404={ohlcv?.sox404}
            liveTick={liveTick}
          />

          <div
            className={`pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${
              darkMode ? "border-gray-700 text-gray-400" : "border-[#EAECEF] text-[#646E82]"
            }`}
          >
            <div className="flex flex-wrap items-center gap-3">
              <span>
                <strong>Fuente:</strong> {asset.source}
              </span>
              <span>
                <strong>Categoría:</strong> {asset.category}
              </span>
              {periodStats && (
                <span className="tabular-nums">
                  <strong>Rango:</strong> {periodStats.start} &rarr; {periodStats.end} ({periodStats.count} pts)
                </span>
              )}
              {asset.basin_hub && (
                <span>
                  <strong>Hub:</strong> {asset.basin_hub}
                </span>
              )}
              {asset.api_gravity !== null && (
                <span>
                  <strong>°API:</strong> {asset.api_gravity}
                </span>
              )}
              {asset.sulfur_pct !== null && (
                <span>
                  <strong>%S:</strong> {asset.sulfur_pct}
                </span>
              )}
            </div>
            <div className="inline-flex items-center gap-1.5 font-mono">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>SHA-256: {asset.integrity_hash.slice(0, 12)}…</span>
            </div>
          </div>
        </div>

        {/* RIGHT (38%): Dedicated FuelTrack Dual Quoting Options (Shipping Average vs Digital Papers) */}
        <div
          className={`w-full xl:w-[38%] p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col gap-4 ${
            darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
          }`}
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
              Motor de Cotización FuelTrack
            </div>
            <h3 className={`text-base font-bold mt-0.5 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
              Opciones de Cotización
            </h3>
          </div>

          {/* Quoting Mode Switch: Envío Físico vs Papers */}
          <div
            className={`grid grid-cols-2 p-1 rounded-xl border ${
              darkMode ? "bg-gray-900 border-gray-700" : "bg-slate-100 border-slate-200"
            }`}
          >
            <button
              type="button"
              onClick={() => setQuoteTab("shipping")}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                quoteTab === "shipping"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : darkMode
                  ? "text-gray-300 hover:text-white"
                  : "text-[#646E82] hover:text-[#0D1D3A]"
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Por Envío Físico</span>
            </button>
            <button
              type="button"
              onClick={() => setQuoteTab("papers")}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                quoteTab === "papers"
                  ? "bg-[#0D1D3A] dark:bg-red-600 text-white shadow-xs"
                  : darkMode
                  ? "text-gray-300 hover:text-white"
                  : "text-[#646E82] hover:text-[#0D1D3A]"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Por Papers</span>
            </button>
          </div>

          {quoteTab === "shipping" ? (
            !asset.is_physical_eligible ? (
              <div
                className={`flex-1 p-5 rounded-xl border flex flex-col justify-center items-center text-center gap-3 ${
                  darkMode ? "bg-gray-900/50 border-gray-700" : "bg-slate-50 border-[#EAECEF]"
                }`}
              >
                <Droplets className="w-8 h-8 text-amber-500" />
                <div className={`text-sm font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                  Activo Exclusivo de Mercado Digital (Papers)
                </div>
                <p className={`text-xs leading-relaxed ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                  La cotización por envío físico aplica únicamente a las 92 corrientes físicas Oil &amp; Gas. Puedes cotizar{" "}
                  <strong>{asset.symbol}</strong> de inmediato en modalidad Papers.
                </p>
                <button
                  type="button"
                  onClick={() => setQuoteTab("papers")}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Ir a Cotización por Papers
                </button>
              </div>
            ) : (
              <form onSubmit={handleCalculateShippingAvg} className="flex flex-col gap-3.5 flex-1">
                {/* Explicit Average Shipping Price Notice */}
                <div
                  className={`p-3 rounded-xl border flex items-start gap-2.5 text-[11px] leading-relaxed ${
                    darkMode
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                      : "bg-emerald-50 border-emerald-200 text-emerald-900"
                  }`}
                >
                  <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <strong>Cálculo de Precio Promedio de Envío:</strong> este módulo conecta con las tarifas logísticas de
                    FuelTrack para estimar un <strong>precio promedio referencial entregado</strong> (commodity + flete +
                    manejo de terminal + Incoterm 2020), sujeto a confirmación final del contrato físico.
                  </div>
                </div>

                <div>
                  <label className={`block text-[11px] font-bold uppercase mb-1 ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
                    Puerto / Terminal de Destino
                  </label>
                  <div className="relative">
                    <MapPin className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={destinationKey}
                      onChange={(e) => setDestinationKey(e.target.value)}
                      className={`w-full pl-8 pr-3 py-2 text-xs font-semibold rounded-xl border focus:outline-none focus:ring-2 focus:ring-emerald-500/35 ${
                        darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                      }`}
                    >
                      {destinations.map((d) => (
                        <option key={d.key} value={d.key}>
                          {d.name} ({d.region})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-[11px] font-bold uppercase mb-1 ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
                      Incoterm 2020
                    </label>
                    <select
                      value={incoterm}
                      onChange={(e) => setIncoterm(e.target.value as QuoteIncoterm)}
                      className={`w-full px-3 py-2 text-xs font-bold rounded-xl border focus:outline-none focus:ring-2 focus:ring-emerald-500/35 ${
                        darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                      }`}
                    >
                      {INCOTERMS.map((inc) => (
                        <option key={inc} value={inc}>
                          {inc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={`block text-[11px] font-bold uppercase mb-1 ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
                      Modo de Transporte
                    </label>
                    <select
                      value={transportMode}
                      onChange={(e) => setTransportMode(e.target.value as ShippingTransportMode)}
                      className={`w-full px-3 py-2 text-xs font-semibold rounded-xl border focus:outline-none focus:ring-2 focus:ring-emerald-500/35 ${
                        darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                      }`}
                    >
                      {TRANSPORT_MODES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className={`block text-[11px] font-bold uppercase mb-1 ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
                    Volumen del Envío ({asset.unit.replace("USD/", "")})
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={shippingQty}
                    onChange={(e) => setShippingQty(e.target.value)}
                    className={`w-full px-3.5 py-2 text-sm font-bold tabular-nums rounded-xl border focus:outline-none focus:ring-2 focus:ring-emerald-500/35 ${
                      darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                    }`}
                  />
                </div>

                {shippingError && (
                  <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-600 dark:text-red-400">
                    {shippingError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={shippingLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Anchor className="w-4 h-4" />
                  <span>{shippingLoading ? "Calculando Precio Promedio..." : "Calcular Precio Promedio de Envío"}</span>
                </button>

                {shippingResult && (
                  <div
                    className={`p-4 rounded-xl border space-y-2.5 text-xs ${
                      darkMode ? "bg-gray-900/70 border-emerald-500/35" : "bg-emerald-50/50 border-emerald-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Precio Promedio Estimado de Envío (Referencial)
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                        {shippingResult.incoterm} &bull; {shippingResult.transport_mode}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <div className={`text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                          Precio Promedio Unitario
                        </div>
                        <div className={`text-lg font-extrabold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                          {formatMarketPrice(shippingResult.average_estimated_unit_price, shippingResult.unit)}
                          <span className="text-[10px] font-normal ml-1">{shippingResult.unit}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                          Total Promedio Estimado
                        </div>
                        <div className="text-lg font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                          ${shippingResult.average_estimated_total_usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      </div>
                    </div>

                    <div className={`pt-2 border-t grid grid-cols-2 gap-y-1 text-[11px] tabular-nums ${darkMode ? "border-gray-700 text-gray-300" : "border-emerald-200/70 text-[#0D1D3A]"}`}>
                      <span>Base Commodity FuelTrack:</span>
                      <span className="text-right font-semibold">{formatMarketPrice(shippingResult.base_commodity_unit_price, shippingResult.unit)}</span>
                      <span>Flete Promedio Logístico:</span>
                      <span className="text-right font-semibold">{formatMarketPrice(shippingResult.freight_unit_cost, shippingResult.unit)}</span>
                      <span>Recargo Combustible (FSC):</span>
                      <span className="text-right font-semibold">{formatMarketPrice(shippingResult.fuel_surcharge_unit_cost, shippingResult.unit)}</span>
                      <span>Terminal &amp; Manejo:</span>
                      <span className="text-right font-semibold">{formatMarketPrice(shippingResult.terminal_handling_unit_cost, shippingResult.unit)}</span>
                      <span>Seguro / Merma Tránsito:</span>
                      <span className="text-right font-semibold">{formatMarketPrice(shippingResult.insurance_and_shrinkage_unit_cost, shippingResult.unit)}</span>
                      {shippingResult.regional_tax_unit_cost > 0 && (
                        <>
                          <span>Impuestos Regionales (DDP):</span>
                          <span className="text-right font-semibold">{formatMarketPrice(shippingResult.regional_tax_unit_cost, shippingResult.unit)}</span>
                        </>
                      )}
                    </div>

                    <div className={`pt-2 border-t text-[10px] space-y-1 ${darkMode ? "border-gray-700 text-gray-400" : "border-emerald-200/70 text-[#646E82]"}`}>
                      <div>
                        <strong>Origen:</strong> {shippingResult.origin_hub}
                      </div>
                      <div>
                        <strong>Destino:</strong> {shippingResult.destination_name}
                        {shippingResult.route_distance_miles ? ` (${shippingResult.route_distance_miles} mi · ${shippingResult.transit_time_estimated})` : ""}
                      </div>
                      <div className="italic">{shippingResult.disclaimer}</div>
                      <div className="font-mono text-[10px] pt-0.5 flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" />
                        <span>SHA-256: {shippingResult.integrity_hash.slice(0, 18)}…</span>
                      </div>
                    </div>
                  </div>
                )}
              </form>
            )
          ) : (
            <form onSubmit={handleCalculatePaperQuote} className="flex flex-col gap-3.5 flex-1">
              <div
                className={`p-3 rounded-xl border text-[11px] leading-relaxed ${
                  darkMode ? "bg-gray-900/50 border-gray-700 text-gray-300" : "bg-slate-50 border-[#EAECEF] text-[#646E82]"
                }`}
              >
                Cotización financiera instantánea sobre el libro Bid / Ask SOX 404 de FuelTrack para contratos digitales{" "}
                <strong>(Papers)</strong> vinculados a <strong>{asset.symbol}</strong>.
              </div>

              <div>
                <label className={`block text-[11px] font-bold uppercase mb-1 ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
                  Dirección del Contrato Paper
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { key: "buy" as const, label: "Compra (LONG · Ask)" },
                      { key: "sell" as const, label: "Venta (SHORT · Bid)" },
                    ]
                  ).map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setPaperSide(s.key)}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        paperSide === s.key
                          ? s.key === "buy"
                            ? "border-emerald-600 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                            : "border-red-600 bg-red-500/12 text-red-700 dark:text-red-300"
                          : darkMode
                          ? "border-gray-700 text-gray-400"
                          : "border-slate-200 text-[#646E82]"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className={`block text-[11px] font-bold uppercase mb-1 ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
                  Unidades / Contratos ({asset.unit.replace("USD/", "")})
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={paperQty}
                  onChange={(e) => setPaperQty(e.target.value)}
                  className={`w-full px-3.5 py-2 text-sm font-bold tabular-nums rounded-xl border focus:outline-none focus:ring-2 focus:ring-red-500/35 ${
                    darkMode ? "bg-gray-900 border-gray-700 text-white" : "bg-slate-50 border-slate-200 text-[#0D1D3A]"
                  }`}
                />
              </div>

              {paperError && (
                <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-600 dark:text-red-400">
                  {paperError}
                </div>
              )}

              <button
                type="submit"
                disabled={paperLoading}
                className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Calculator className="w-4 h-4" />
                <span>{paperLoading ? "Cotizando Paper..." : "Calcular Cotización Paper"}</span>
              </button>

              {paperResult && (
                <div
                  className={`p-4 rounded-xl border space-y-2.5 text-xs ${
                    darkMode ? "bg-gray-900/70 border-red-500/35" : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-red-600 dark:text-red-400">
                      Cotización Paper FuelTrack (60s)
                    </span>
                    <span className="font-mono text-[10px] font-bold">Spread {paperResult.spread_bps} bps</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className={`text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>Precio Ejecutado</div>
                      <div className={`text-lg font-extrabold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                        {formatMarketPrice(paperResult.executed_unit_price, paperResult.unit)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>Total Notional USD</div>
                      <div className="text-lg font-extrabold tabular-nums text-red-600 dark:text-red-400">
                        ${paperResult.total_notional_usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>

                  <div className={`pt-2 border-t grid grid-cols-2 gap-y-1 text-[11px] tabular-nums ${darkMode ? "border-gray-700 text-gray-300" : "border-slate-200 text-[#0D1D3A]"}`}>
                    <span>Bid (Venta):</span>
                    <span className="text-right font-semibold">{formatMarketPrice(paperResult.bid_price, paperResult.unit)}</span>
                    <span>Ask (Compra):</span>
                    <span className="text-right font-semibold">{formatMarketPrice(paperResult.ask_price, paperResult.unit)}</span>
                    <span>Referencia Dinámica:</span>
                    <span className="text-right font-semibold">{formatMarketPrice(paperResult.fueltrack_dynamic_price, paperResult.unit)}</span>
                  </div>

                  <div className={`pt-2 border-t text-[10px] font-mono flex items-center gap-1 ${darkMode ? "border-gray-700 text-gray-400" : "border-slate-200 text-[#646E82]"}`}>
                    <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span>SHA-256: {paperResult.integrity_hash.slice(0, 18)}…</span>
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
      )}
    </motion.div>
  );
};

export default CommodityWorkspacePanel;
