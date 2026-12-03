import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Anchor,
  ArrowLeft,
  ArrowUpRight,
  CandlestickChart,
  Layers,
  RefreshCw,
  ShieldCheck,
  Star,
  TrendingUp,
} from "lucide-react";
import InteractivePriceChart from "./InteractivePriceChart";
import PhysicalIncotermFlow from "./PhysicalIncotermFlow";
import {
  ChartTimeframe,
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

const WORKSPACE_TIMEFRAMES: ChartTimeframe[] = ["1W", "1M", "3M", "6M", "1Y", "ALL"];

const CommodityWorkspacePanel: React.FC<CommodityWorkspacePanelProps> = ({
  asset,
  allItems,
  defaultTab = "shipping",
  onBack,
  onSelectAsset,
  onOpenInHome,
  onOpenInTrading,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const { isFavorite, toggleFavorite } = useMarketFavorites();
  const isEn = lang === "en";

  // Chart + live SSE state (ALWAYS visible regardless of Physical vs Papers mode)
  const [tf, setTf] = useState<ChartTimeframe>("1M");
  const [ohlcv, setOhlcv] = useState<OhlcvResponse | null>(null);
  const [liveTick, setLiveTick] = useState<LiveCandleTick | null>(null);
  const [loadingChart, setLoadingChart] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  // Mode switcher: Physical Incoterms flow vs Papers (Physical option ONLY available when asset.is_physical_eligible)
  const [workspaceView, setWorkspaceView] = useState<"shipping" | "papers">(
    asset.is_physical_eligible && defaultTab === "shipping" ? "shipping" : "papers"
  );

  useEffect(() => {
    setWorkspaceView(
      asset.is_physical_eligible && defaultTab === "shipping" ? "shipping" : "papers"
    );
  }, [asset.symbol, asset.is_physical_eligible, defaultTab]);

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

  const displayPrice = liveTick?.last_candle?.close ?? asset.price ?? ohlcv?.latest_price ?? null;
  const fav = isFavorite(asset.symbol);
  const dailyPos = (asset.change_pct ?? 0) >= 0;

  const soxBid = ohlcv?.sox404?.fueltrack_bid_price ?? (displayPrice !== null ? displayPrice * 0.9988 : null);
  const soxAsk = ohlcv?.sox404?.fueltrack_ask_price ?? (displayPrice !== null ? displayPrice * 1.0012 : null);
  const effectiveMode: "shipping" | "papers" =
    asset.is_physical_eligible && workspaceView === "shipping" ? "shipping" : "papers";

  const chartCard = (
    <div
      className={`p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col justify-between gap-4 ${
        effectiveMode === "shipping" ? "w-full" : "w-full xl:w-[68%]"
      } ${darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"}`}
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
              {formatChangePct(asset.change_pct)} &bull; {isEn ? "Session" : "Sesión"}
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
            title={isEn ? "Reload FuelTrack history" : "Recargar histórico FuelTrack"}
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
                {isEn ? `Return (${tf})` : `Retorno (${tf})`}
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
        heightClassName={effectiveMode === "shipping" ? "h-[36vh] min-h-[290px] max-h-[410px]" : "h-[44vh] min-h-[340px] max-h-[500px]"}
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
              <strong>{isEn ? "Range:" : "Rango:"}</strong> {periodStats.start} &rarr; {periodStats.end} ({periodStats.count} pts)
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
  );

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
            <span>{isEn ? "Back to Catalog" : "Volver al Catálogo"}</span>
          </button>

          <button
            type="button"
            onClick={(e) => toggleFavorite(asset.symbol, e)}
            title={fav ? "Remove favorite" : "Add to Watchlist"}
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
                ? "Physical Eligible + Papers"
                : "Físico Elegible + Papers"
              : isEn
              ? "Digital Market / Papers Only"
              : "Solo Mercado Digital / Papers"}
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
            <span>{isEn ? "Open in Home" : "Abrir en Home"}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Top Mode Switcher: Shows Physical option ONLY if eligible; otherwise Papers only */}
      <div
        className={`p-2 rounded-2xl border flex flex-wrap items-center justify-between gap-2 ${
          darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {asset.is_physical_eligible && (
            <button
              type="button"
              onClick={() => setWorkspaceView("shipping")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                effectiveMode === "shipping"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : darkMode
                  ? "text-gray-300 hover:bg-gray-700"
                  : "text-[#0D1D3A] hover:bg-slate-100"
              }`}
            >
              <Anchor className="w-3.5 h-3.5" />
              <span>
                {isEn
                  ? "Physical Delivery · Incoterms 2020 & Route Map"
                  : "Envío Físico · Incoterms 2020 & Mapa Interactivo"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setWorkspaceView("papers")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
              effectiveMode === "papers"
                ? "bg-[#0D1D3A] dark:bg-red-600 text-white shadow-xs"
                : darkMode
                ? "text-gray-300 hover:bg-gray-700"
                : "text-[#0D1D3A] hover:bg-slate-100"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              {isEn
                ? "Papers · Live Market Chart & Trading View"
                : "Papers · Gráfico de Mercado & Vista Trading"}
            </span>
          </button>
        </div>

        <div className={`px-3 text-[11px] font-semibold ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
          {asset.symbol} &bull; {formatMarketPrice(displayPrice, asset.unit)} {asset.unit}
        </div>
      </div>

      {/* ALWAYS VISIBLE Price & Candlestick Chart */}
      {effectiveMode === "shipping" ? (
        <div className="flex flex-col gap-4 w-full">
          {chartCard}
          <PhysicalIncotermFlow
            asset={asset}
            onSwitchToPapers={() => setWorkspaceView("papers")}
          />
        </div>
      ) : (
        <div className="w-full flex flex-col xl:flex-row gap-4 items-stretch">
          {chartCard}

          {/* RIGHT (32%): Read-only Market Summary + "Ver en Trading" Handoff (NO buy/purchase registration) */}
          <div
            className={`w-full xl:w-[32%] p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col justify-between gap-4 ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
            }`}
          >
            <div className="space-y-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                  <CandlestickChart className="w-3.5 h-3.5" />
                  <span>{isEn ? "Digital Market (Papers)" : "Mercado Digital (Papers)"}</span>
                </div>
                <h3 className={`text-base font-bold mt-0.5 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                  {isEn ? "Market Reference & Execution Handoff" : "Referencia de Mercado & Acceso a Trading"}
                </h3>
              </div>

              <div
                className={`p-4 rounded-xl border space-y-2.5 ${
                  darkMode ? "bg-gray-900/60 border-gray-700" : "bg-slate-50 border-[#EAECEF]"
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className={darkMode ? "text-gray-400" : "text-[#646E82]"}>
                    {isEn ? "Live FuelTrack Spot" : "Precio Vivo FuelTrack"}
                  </span>
                  <span className={`font-extrabold text-base tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                    {formatMarketPrice(displayPrice, asset.unit)} <span className="text-[10px] font-normal">{asset.unit}</span>
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-gray-700 text-xs">
                  <div>
                    <div className={`text-[10px] uppercase font-bold ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      Bid (Ref.)
                    </div>
                    <div className="font-bold tabular-nums text-red-600 dark:text-red-400">
                      {formatMarketPrice(soxBid, asset.unit)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-[10px] uppercase font-bold ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      Ask (Ref.)
                    </div>
                    <div className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatMarketPrice(soxAsk, asset.unit)}
                    </div>
                  </div>
                </div>
              </div>

              <div
                className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                  darkMode
                    ? "bg-slate-900/40 border-gray-700 text-gray-300"
                    : "bg-slate-50/90 border-[#EAECEF] text-[#646E82]"
                }`}
              >
                {isEn ? (
                  <>
                    In <strong>Market Price (Papers)</strong> you can monitor real-time candlesticks, indicators, and
                    FuelTrack reference spreads. Order placement for <strong>{asset.symbol}</strong> is routed directly
                    in the dedicated <strong>Trading</strong> module.
                  </>
                ) : (
                  <>
                    En <strong>Market Price (Papers)</strong> visualizas velas históricas, indicadores EMA/SMA y precios de
                    referencia FuelTrack sin registrar compras aquí. La operación de <strong>{asset.symbol}</strong> se
                    gestionará en el módulo de <strong>Trading</strong>.
                  </>
                )}
              </div>

              {asset.is_physical_eligible && (
                <button
                  type="button"
                  onClick={() => setWorkspaceView("shipping")}
                  className={`w-full py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    darkMode
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                      : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                  }`}
                >
                  <Anchor className="w-3.5 h-3.5" />
                  <span>{isEn ? "Switch to Physical Delivery Quote" : "Cotizar Envío Físico (Incoterms)"}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onOpenInTrading(asset)}
              className="w-full py-3 px-4 rounded-xl bg-[#0D1D3A] hover:bg-[#152c54] dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <TrendingUp className="w-4 h-4" />
              <span>{isEn ? "View in Trading" : "Ver en Trading"}</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
};

export default CommodityWorkspacePanel;
