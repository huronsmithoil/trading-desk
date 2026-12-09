import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import {
  Anchor,
  ArrowLeft,
  ArrowUpRight,
  CandlestickChart,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  TrendingUp,
  Truck,
} from "lucide-react";
import InteractivePriceChart from "./InteractivePriceChart";
import PhysicalIncotermFlow from "./PhysicalIncotermFlow";
import {
  LiveCandleTick,
  MarketItem,
  OhlcvResponse,
  fetchMarketOhlcv,
  formatChangePct,
  formatMarketPrice,
  openMarketStream,
} from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";
import { useMarketFavorites } from "../../hooks/useMarketFavorites";

interface CommodityWorkspacePanelProps {
  asset: MarketItem;
  allItems: MarketItem[];
  defaultTab?: "shipping" | "papers";
  onBack: () => void;
  onSelectAsset: (item: MarketItem) => void;
  onOpenInHome: (item: MarketItem) => void;
  onOpenInTrading: (item: MarketItem) => void;
}

const CommodityWorkspacePanel: React.FC<CommodityWorkspacePanelProps> = ({
  asset,
  allItems,
  defaultTab,
  onBack,
  onSelectAsset,
  onOpenInTrading,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const { isFavorite, toggleFavorite } = useMarketFavorites();
  const isEn = lang === "en";

  // Always load ALL history with automatic 1M zoom window on every commodity switch
  const [ohlcv, setOhlcv] = useState<OhlcvResponse | null>(null);
  const [liveTick, setLiveTick] = useState<LiveCandleTick | null>(null);
  const [loadingChart, setLoadingChart] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  // Clean 2-state workspace: "overview" (chart + 3 lateral options) | "referential_quote" (chart hidden, full-width Incoterms)
  const [viewMode, setViewMode] = useState<"overview" | "referential_quote">(
    defaultTab === "shipping" && asset.is_physical_eligible ? "referential_quote" : "overview"
  );
  const [logisticsNotified, setLogisticsNotified] = useState(false);

  useEffect(() => {
    setLogisticsNotified(false);
    setViewMode(defaultTab === "shipping" && asset.is_physical_eligible ? "referential_quote" : "overview");
  }, [asset.symbol, asset.is_physical_eligible, defaultTab]);

  useEffect(() => {
    const controller = new AbortController();
    setOhlcv(null);
    setLiveTick(null);
    setLoadingChart(true);

    fetchMarketOhlcv(asset.symbol, "ALL", controller.signal)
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
  }, [asset.symbol, refreshTick]);

  useEffect(() => {
    const close = openMarketStream(asset.symbol, (tick) => setLiveTick(tick));
    return close;
  }, [asset.symbol]);

  const periodStats = useMemo(() => {
    const pts = ohlcv?.points || [];
    if (!pts.length) return null;
    const sliced = pts.filter((p) => p.time >= pts[pts.length - 1].time - 30 * 86400);
    const usePts = sliced.length >= 2 ? sliced : pts;
    const high = Math.max(...usePts.map((p) => p.high));
    const low = Math.min(...usePts.map((p) => p.low));
    const firstClose = usePts[0]?.close;
    const lastClose = usePts[usePts.length - 1]?.close;
    const ret =
      firstClose > 0
        ? Number((((lastClose - firstClose) / firstClose) * 100).toFixed(2))
        : ohlcv?.change_pct ?? null;
    return {
      high,
      low,
      ret,
      count: pts.length,
      start: pts[0].date,
      end: pts[pts.length - 1].date,
    };
  }, [ohlcv]);

  const displayPrice = liveTick?.last_candle?.close ?? asset.price ?? ohlcv?.latest_price ?? null;
  const fav = isFavorite(asset.symbol);
  const dailyPos = (asset.change_pct ?? 0) >= 0;

  const soxBid = ohlcv?.sox404?.fueltrack_bid_price ?? (displayPrice !== null ? displayPrice * 0.9988 : null);
  const soxAsk = ohlcv?.sox404?.fueltrack_ask_price ?? (displayPrice !== null ? displayPrice * 1.0012 : null);

  const handleLogisticsClick = () => {
    setLogisticsNotified(true);
    toast.success(
      isEn
        ? `HSO Logistics priority dispatch requested for ${asset.symbol}. Module ready to quote safely.`
        : `HSO Logistics seleccionado para ${asset.symbol}. Modalidad prioritaria asegurada próximamente habilitada.`
    );
  };

  return (
    <motion.div
      key={asset.symbol}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex flex-col gap-4 w-full"
    >
      {/* Top HSO Navigation & Asset Switcher Bar */}
      <div
        className={`p-4 rounded-2xl border shadow-[0_4px_18px_rgba(0,0,0,0.03)] flex flex-wrap items-center justify-between gap-3 ${
          darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={viewMode === "referential_quote" ? () => setViewMode("overview") : onBack}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              darkMode
                ? "bg-gray-900 border-gray-700 text-gray-100 hover:bg-gray-700"
                : "bg-slate-50 border-[#EAECEF] text-[#0D1D3A] hover:bg-slate-100"
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              {viewMode === "referential_quote"
                ? isEn
                  ? "Back to Chart & Options"
                  : "Volver a Gráfica y Opciones"
                : isEn
                ? "Back to Catalog"
                : "Volver al Catálogo"}
            </span>
          </button>

          <button
            type="button"
            onClick={(e) => toggleFavorite(asset.symbol, e)}
            title={
              fav
                ? isEn
                  ? "Remove favorite"
                  : "Quitar de favoritos"
                : isEn
                ? "Add to Watchlist"
                : "Agregar a Watchlist"
            }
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
            {asset.is_physical_eligible
              ? isEn
                ? "Physical Price Eligible"
                : "Precio Físico Elegible"
              : isEn
              ? "Digital / Paper Only"
              : "Solo Digital / Papers"}
          </span>

          {viewMode === "referential_quote" && (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-red-600/10 text-red-600 dark:text-red-400">
              {asset.symbol} &bull; {formatMarketPrice(displayPrice, asset.unit)} {asset.unit}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allItems.length > 1 && (
            <select
              aria-label={isEn ? "Switch commodity" : "Cambiar commodity"}
              value={asset.symbol}
              onChange={(e) => {
                const found = allItems.find((x) => x.symbol === e.target.value);
                if (found) onSelectAsset(found);
              }}
              className={`max-w-[270px] px-3 py-1.5 text-xs font-semibold rounded-xl border focus:outline-none focus:ring-2 focus:ring-red-500/35 ${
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

          {viewMode === "referential_quote" && (
            <button
              type="button"
              onClick={() => onOpenInTrading(asset)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D1D3A] hover:bg-[#152c54] dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{isEn ? "Go to Trade" : "Ir a Trade"}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* VIEW 1 (DEFAULT): Chart Left (68%, ALL + 1M Zoom) + Lateral 3-Option Panel Right (32%) */}
      {viewMode === "overview" ? (
        <div className="w-full flex flex-col xl:flex-row gap-4 items-stretch">
          {/* LEFT (68%): Price & Full ALL Historical Candlestick Chart (default 1M zoom) */}
          <div
            className={`w-full xl:w-[68%] p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col justify-between gap-4 ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-red-600/10 text-red-600 dark:text-red-400">
                    {asset.symbol}
                  </span>
                  <span
                    className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                      asset.is_physical_eligible
                        ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                        : "bg-slate-500/12 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {asset.is_physical_eligible
                      ? isEn
                        ? "Physical Price"
                        : "Precio Físico"
                      : isEn
                      ? "Market Price (Digital)"
                      : "Precio Digital"}
                  </span>
                </div>
                <h2 className={`text-base sm:text-xl font-bold mt-1 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                  {asset.name}
                </h2>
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
                    {formatChangePct(asset.change_pct)} &bull; {isEn ? "Session" : "Sesión"}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRefreshTick((v) => v + 1)}
                  title={isEn ? "Reload history" : "Recargar histórico"}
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
                      {isEn ? "Period High (1M)" : "Máximo (1M)"}
                    </div>
                    <div className={`text-sm font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {periodStats ? formatMarketPrice(periodStats.high, asset.unit) : "—"}
                    </div>
                  </div>
                  <div className={`px-3.5 py-2 rounded-xl border ${darkMode ? "bg-gray-900/40 border-gray-700" : "bg-slate-50/80 border-[#EAECEF]"}`}>
                    <div className={`text-[10px] font-semibold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isEn ? "Period Low (1M)" : "Mínimo (1M)"}
                    </div>
                    <div className={`text-sm font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {periodStats ? formatMarketPrice(periodStats.low, asset.unit) : "—"}
                    </div>
                  </div>
                  <div className={`px-3.5 py-2 rounded-xl border ${darkMode ? "bg-gray-900/40 border-gray-700" : "bg-slate-50/80 border-[#EAECEF]"}`}>
                    <div className={`text-[10px] font-semibold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isEn ? "Return (1M)" : "Retorno (1M)"}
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
              timeframe="ALL"
              visibleWindow="1M"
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
                  <strong>{isEn ? "Source:" : "Fuente:"}</strong> {asset.source}
                </span>
                <span>
                  <strong>{isEn ? "Category:" : "Categoría:"}</strong> {asset.category}
                </span>
                {periodStats && (
                  <span className="tabular-nums">
                    <strong>{isEn ? "Full Range:" : "Histórico:"}</strong> {periodStats.start} &rarr; {periodStats.end} ({periodStats.count} pts)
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
              <div className="inline-flex items-center gap-1.5 text-[11px]">
                <Clock className="w-3.5 h-3.5 text-emerald-500" />
                <span>
                  {isEn ? "Updated:" : "Actualizado:"} {new Date(asset.source_timestamp).toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT (32%): Clean Lateral Options Panel */}
          <div
            className={`w-full xl:w-[32%] p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col justify-between gap-4 ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
            }`}
          >
            <div className="space-y-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                  {asset.is_physical_eligible ? <SlidersHorizontal className="w-3.5 h-3.5" /> : <CandlestickChart className="w-3.5 h-3.5" />}
                  <span>
                    {asset.is_physical_eligible
                      ? isEn
                        ? "Asset Operations"
                        : "Opciones de Operación"
                      : isEn
                      ? "Digital Market"
                      : "Mercado Digital"}
                  </span>
                </div>
                <h3 className={`text-base font-bold mt-0.5 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                  {asset.is_physical_eligible
                    ? isEn
                      ? "Select How to Proceed"
                      : "¿Cómo deseas continuar?"
                    : isEn
                    ? "Trade Reference"
                    : "Acceso Directo a Trading"}
                </h3>
              </div>

              {/* Spot / Bid / Ask Telemetry Card */}
              <div
                className={`p-4 rounded-xl border space-y-2.5 ${
                  darkMode ? "bg-gray-900/60 border-gray-700" : "bg-slate-50 border-[#EAECEF]"
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className={darkMode ? "text-gray-400" : "text-[#646E82]"}>
                    {asset.is_physical_eligible
                      ? isEn
                        ? "Physical Spot Price"
                        : "Precio Físico Vivo"
                      : isEn
                      ? "Digital Reference Spot"
                      : "Precio Referencial"}
                  </span>
                  <span className={`font-extrabold text-base tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                    {formatMarketPrice(displayPrice, asset.unit)} <span className="text-[10px] font-normal">{asset.unit}</span>
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-gray-700 text-xs">
                  <div>
                    <div className={`text-[10px] uppercase font-bold ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      Bid
                    </div>
                    <div className="font-bold tabular-nums text-red-600 dark:text-red-400">
                      {formatMarketPrice(soxBid, asset.unit)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-[10px] uppercase font-bold ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      Ask
                    </div>
                    <div className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatMarketPrice(soxAsk, asset.unit)}
                    </div>
                  </div>
                </div>
              </div>

              {/* PRIMARY OPTION 1: Ir a Trade */}
              <button
                type="button"
                onClick={() => onOpenInTrading(asset)}
                className="w-full py-3 px-4 rounded-xl bg-[#0D1D3A] hover:bg-[#152c54] dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-extrabold flex items-center justify-between gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <TrendingUp className="w-4 h-4" />
                  <span>{isEn ? "Go to Trade" : "Ir a Trade"}</span>
                </span>
                <ArrowUpRight className="w-4 h-4" />
              </button>

              {asset.is_physical_eligible ? (
                <>
                  {/* PRIMARY OPTION 2: Cotizar con HSO Logistics (Security Featured Card + CTA) */}
                  <div
                    className={`p-4 rounded-2xl border-2 space-y-3 ${
                      darkMode
                        ? "bg-red-950/20 border-red-500/40"
                        : "bg-red-50/45 border-red-200"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-red-600 dark:text-red-400">
                          {isEn ? "Recommended · Highest Security" : "Recomendado · Mayor Seguridad"}
                        </div>
                        <p className={`text-[11px] leading-relaxed mt-0.5 ${darkMode ? "text-gray-300" : "text-[#334155]"}`}>
                          {isEn
                            ? "HSO Logistics protects every shipment: verified counterparty chain, end-to-end custody assurance, and Q&Q inspection control."
                            : "Cotizar con HSO Logistics es la vía más segura: nosotros respaldamos y aseguramos la operación física, trazabilidad verificada y control Q&Q de extremo a extremo."}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleLogisticsClick}
                      className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold flex items-center justify-between gap-2 shadow-xs transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Truck className="w-4 h-4" />
                        <span>{isEn ? "Quote with HSO Logistics" : "Cotizar con HSO Logistics"}</span>
                      </span>
                      {logisticsNotified ? <CheckCircle2 className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                    </button>

                    {logisticsNotified && (
                      <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">
                        {isEn
                          ? "HSO Logistics desk flagged for this stream. Managed logistics onboarding will be available directly here."
                          : "Solicitud HSO Logistics registrada. Pronto podrás gestionar la cotización logística asegurada directamente aquí."}
                      </div>
                    )}
                  </div>

                  {/* VISUAL BARRIER BETWEEN EXECUTION/LOGISTICS AND REFERENTIAL QUOTE */}
                  <div
                    className="relative flex items-center py-1"
                    aria-label={isEn ? "Separator between execution and reference" : "Separador entre operación y referencia"}
                  >
                    <div className={`grow border-t-2 border-dashed ${darkMode ? "border-gray-700" : "border-slate-200"}`} />
                    <span
                      className={`mx-3 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
                        darkMode
                          ? "bg-gray-900 border-gray-700 text-gray-400"
                          : "bg-slate-50 border-[#EAECEF] text-[#646E82]"
                      }`}
                    >
                      {isEn ? "Referential Inquiry" : "Solo Referencia"}
                    </span>
                    <div className={`grow border-t-2 border-dashed ${darkMode ? "border-gray-700" : "border-slate-200"}`} />
                  </div>

                  {/* SECONDARY OPTION 3: Cotización de Referencia para Envíos (Hides chart when opened) */}
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setViewMode("referential_quote")}
                      className={`w-full py-2.5 px-4 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        darkMode
                          ? "bg-gray-900/70 border-gray-700 text-gray-100 hover:border-red-500/60"
                          : "bg-white border-[#EAECEF] text-[#0D1D3A] hover:border-[#0D1D3A]/40 hover:bg-slate-50"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Anchor className="w-4 h-4 text-[#0D1D3A] dark:text-red-400" />
                        <span>
                          {isEn
                            ? "Referential Shipping Quote"
                            : "Cotización de Referencia para Envíos"}
                        </span>
                      </span>
                      <ArrowUpRight className="w-4 h-4 opacity-70" />
                    </button>
                    <p className={`text-[10px] leading-relaxed ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isEn
                        ? "Opens the full-width Incoterms 2020 estimator by wellhead/refinery/port and hides this chart for clean focus."
                        : "Abre el simulador referencial por pozo, refinería e Incoterms 2020 a pantalla completa (oculta la gráfica para mayor comodidad)."}
                    </p>
                  </div>
                </>
              ) : (
                <div
                  className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                    darkMode
                      ? "bg-slate-900/40 border-gray-700 text-gray-300"
                      : "bg-slate-50/90 border-[#EAECEF] text-[#646E82]"
                  }`}
                >
                  {isEn ? (
                    <>
                      <strong>{asset.symbol}</strong> is a digital market instrument. Physical shipping and HSO Logistics
                      are disabled for digital contracts — use <strong>Go to Trade</strong> above to continue.
                    </>
                  ) : (
                    <>
                      <strong>{asset.symbol}</strong> corresponde exclusivamente al mercado digital. Los módulos de
                      envío físico no aplican; utiliza <strong>Ir a Trade</strong> para operar este instrumento.
                    </>
                  )}
                </div>
              )}
            </div>

            <div className={`pt-2 border-t text-[10px] flex items-center justify-between ${darkMode ? "border-gray-700 text-gray-400" : "border-[#EAECEF] text-[#646E82]"}`}>
              <span>{isEn ? "Market Data" : "Datos de Mercado"}</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">HSO Desk · Live</span>
            </div>
          </div>
        </div>
      ) : (
        /* VIEW 2: Referential Shipping Quote (Chart is HIDDEN, full width clean HSO layout) */
        <PhysicalIncotermFlow
          asset={asset}
          onSwitchToPapers={() => setViewMode("overview")}
        />
      )}
    </motion.div>
  );
};

export default CommodityWorkspacePanel;
