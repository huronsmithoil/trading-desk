import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ChevronDown,
  Clock,
  Compass,
  Layers,
  PieChart as PieChartIcon,
  Star,
  TrendingUp,
} from "lucide-react";
import InteractivePriceChart from "../markets/InteractivePriceChart";
import PriceSparkline from "../markets/PriceSparkline";
import {
  ChartTimeframe,
  MarketItem,
  OhlcvResponse,
  fetchMarketOhlcv,
  formatChangePct,
  formatMarketPrice,
} from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";
import { useMarketFavorites } from "../../hooks/useMarketFavorites";

export interface PortfolioWidgetSharedProps {
  markets: MarketItem[];
  loadingMarkets: boolean;
  onSelectMarket: (item: MarketItem) => void;
  onNavigateMarkets: () => void;
}

type PortfolioSourceFilter = "All Markets" | "Físicos (Oil & Gas)" | "Crude Oil" | "Natural Gas & NGLs";

const FILTER_OPTIONS: PortfolioSourceFilter[] = [
  "All Markets",
  "Físicos (Oil & Gas)",
  "Crude Oil",
  "Natural Gas & NGLs",
];

function filterByPortfolioScope(items: MarketItem[], scopeFilter: PortfolioSourceFilter): MarketItem[] {
  if (scopeFilter === "Físicos (Oil & Gas)") return items.filter((m) => m.is_physical_eligible);
  if (scopeFilter === "Crude Oil") return items.filter((m) => m.is_physical_eligible && m.physical_group === "Crude Oil");
  if (scopeFilter === "Natural Gas & NGLs") {
    return items.filter((m) => m.is_physical_eligible && m.physical_group === "Natural Gas & NGLs");
  }
  return items;
}

function formatScopeLabel(scope: PortfolioSourceFilter, isEn: boolean): string {
  switch (scope) {
    case "All Markets":
      return isEn ? "All Markets" : "Todos los Mercados";
    case "Físicos (Oil & Gas)":
      return isEn ? "Physical (Oil & Gas)" : "Físicos (Oil & Gas)";
    case "Crude Oil":
      return isEn ? "Crude Oil" : "Crudo";
    case "Natural Gas & NGLs":
      return isEn ? "Natural Gas & NGLs" : "Gas Natural y NGLs";
    default:
      return scope;
  }
}

interface StoredPosition {
  symbol: string;
  quantity: number;
  value_usd: number;
}

function readStoredPositions(): StoredPosition[] {
  try {
    const raw = localStorage.getItem("hso_portfolio_positions");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/* 1. BalanceWidget (Signature Crimson Gradient + Zero Synthetic Balance)     */
/* -------------------------------------------------------------------------- */
export const BalanceWidget: React.FC<PortfolioWidgetSharedProps> = () => {
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const positions = useMemo(() => readStoredPositions(), []);
  const totalBalance = useMemo(
    () => positions.reduce((acc, p) => acc + (Number(p.value_usd) || 0), 0),
    [positions]
  );

  return (
    <motion.div
      whileHover={{ scale: 1.01 }}
      transition={{ type: "spring", stiffness: 360, damping: 28 }}
      className="bg-gradient-to-br from-[#E31837] to-[#8a0b1e] p-6 lg:p-7 rounded-3xl shadow-lg border border-red-800/20 h-full min-h-[260px] flex flex-col justify-between relative overflow-hidden text-white"
    >
      <div className="absolute top-0 right-0 w-36 h-36 bg-white opacity-5 rounded-bl-full pointer-events-none" />
      <div className="absolute bottom-0 right-0 p-6 opacity-20 pointer-events-none">
        <svg width="42" height="26" viewBox="0 0 40 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="40" height="24" rx="4" fill="white" />
          <rect y="4" width="40" height="6" fill="black" />
        </svg>
      </div>

      <div>
        <p className="text-white/80 font-semibold mb-2 tracking-widest uppercase text-xs">
          {isEn ? "Total Balance" : "Balance Total"}
        </p>
        <h2 className="text-4xl lg:text-5xl font-bold tracking-tight tabular-nums">
          ${totalBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </h2>
      </div>

      <div className="mt-6 pt-4 border-t border-white/15 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2 text-white/95 font-medium tabular-nums">
          <TrendingUp className="w-4 h-4 text-emerald-300" />
          <span className="text-emerald-300 font-bold">+$0.00 (0.00%)</span>
          <span className="text-white/65 uppercase tracking-wider text-[10px]">
            {isEn ? "All time" : "Histórico"}
          </span>
        </div>
        <span className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/15">
          USD Desk
        </span>
      </div>
    </motion.div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. AssetAllocationWidget (Zero-Mock Donut + Quantity/Value Toggle)         */
/* -------------------------------------------------------------------------- */
const DONUT_COLORS = ["#3B82F6", "#10B981", "#F59E0B", "#E31837", "#6366F1"];

export const AssetAllocationWidget: React.FC<PortfolioWidgetSharedProps> = ({
  markets,
  onNavigateMarkets,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { favorites } = useMarketFavorites();
  const [viewMode, setViewMode] = useState<"quantity" | "value">("quantity");
  const positions = useMemo(() => readStoredPositions(), []);

  const slices = useMemo(() => {
    if (!positions.length) return [];
    const total = positions.reduce(
      (sum, p) => sum + (viewMode === "quantity" ? Number(p.quantity) || 0 : Number(p.value_usd) || 0),
      0
    );
    if (total <= 0) return [];

    let offsetAcc = 0;
    const circumference = 2 * Math.PI * 38;
    return positions.map((p, idx) => {
      const val = viewMode === "quantity" ? Number(p.quantity) || 0 : Number(p.value_usd) || 0;
      const pct = val / total;
      const dash = pct * circumference;
      const slice = {
        name: p.symbol,
        val,
        pct: Math.round(pct * 100),
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
        strokeDasharray: `${dash} ${circumference}`,
        strokeDashoffset: -offsetAcc,
      };
      offsetAcc += dash;
      return slice;
    });
  }, [positions, viewMode]);

  const favCount = useMemo(
    () => markets.filter((m) => favorites.includes(m.symbol.toUpperCase())).length,
    [markets, favorites]
  );

  return (
    <div
      className={`backdrop-blur-xl p-6 lg:p-7 rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.04)] border h-full flex flex-col justify-between transition-all hover:shadow-lg ${
        darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
      }`}
    >
      <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
        <div className="flex items-center gap-3">
          <h3 className={`text-sm font-bold tracking-widest uppercase ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
            {isEn ? "Asset Allocation" : "Asignación de Activos"}
          </h3>
          <div className={`flex rounded-lg p-0.5 ${darkMode ? "bg-gray-700" : "bg-slate-100"}`}>
            {(["quantity", "value"] as const).map((mode) => {
              const active = viewMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={`relative px-3 py-1 rounded-md text-[10px] uppercase font-bold tracking-wider transition-colors cursor-pointer ${
                    active
                      ? darkMode
                        ? "text-white"
                        : "text-[#0D1D3A]"
                      : darkMode
                      ? "text-gray-400 hover:text-gray-200"
                      : "text-[#646E82] hover:text-[#0D1D3A]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="portfolio-alloc-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className={`absolute inset-0 rounded-md shadow-xs ${darkMode ? "bg-gray-600" : "bg-white"}`}
                    />
                  )}
                  <span className="relative z-10">
                    {mode === "quantity" ? (isEn ? "Quantity" : "Cantidad") : isEn ? "Value" : "Valor"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <span
          className={`text-[10px] uppercase font-bold tracking-wider px-3 py-1 rounded-full hidden sm:block ${
            darkMode ? "bg-gray-700 text-gray-300" : "bg-slate-100 text-[#646E82]"
          }`}
        >
          {isEn ? "Portfolio" : "Portafolio"}
        </span>
      </div>

      {slices.length > 0 ? (
        <div className="flex flex-col md:flex-row items-center justify-between gap-6 my-auto">
          <div className="relative w-44 h-44 shrink-0">
            <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
              {slices.map((s) => (
                <circle
                  key={s.name}
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke={s.color}
                  strokeWidth="12"
                  strokeDasharray={s.strokeDasharray}
                  strokeDashoffset={s.strokeDashoffset}
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className={`text-[10px] uppercase font-bold ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                {isEn ? "Assets" : "Activos"}
              </span>
              <span className={`text-xl font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                {slices.length}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 w-full md:w-1/2">
            {slices.map((s) => (
              <div
                key={s.name}
                className={`flex justify-between items-center text-sm p-2.5 rounded-xl transition-colors ${
                  darkMode ? "hover:bg-gray-700/60" : "hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                  <span className={`font-semibold ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>{s.name}</span>
                </div>
                <span className={`font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>{s.pct}%</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col md:flex-row items-center justify-between gap-6 my-auto">
          <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 100 100" className="w-full h-full">
              <circle
                cx="50"
                cy="50"
                r="38"
                fill="transparent"
                stroke={darkMode ? "#374151" : "#EAECEF"}
                strokeWidth="11"
                strokeDasharray="6 4"
              />
            </svg>
            <PieChartIcon className={`w-6 h-6 absolute ${darkMode ? "text-gray-500" : "text-slate-400"}`} />
          </div>

          <div className="flex-1 text-center md:text-left">
            <p className={`text-sm font-bold ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
              {isEn ? "No active physical or cash allocations" : "Sin asignaciones físicas o bancarias activas"}
            </p>
            <p className={`text-xs mt-1 leading-relaxed ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {isEn
                ? "Allocation will calculate automatically from your live orders once physical execution or USD funds are active."
                : "La distribución se calculará automáticamente con tus órdenes reales al habilitar ejecución física o fondos USD."}
              {favCount > 0 &&
                (isEn
                  ? ` You have ${favCount} favorites tracked in Watchlist.`
                  : ` Tienes ${favCount} favoritos monitoreados en Watchlist.`)}
            </p>
            <button
              type="button"
              onClick={onNavigateMarkets}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{isEn ? "Explore Oil & Gas Physical →" : "Explorar Oil & Gas Physical →"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. PerformanceWidget (Zero-Mock Empty Account + Optional Live Benchmark)   */
/* -------------------------------------------------------------------------- */
export const PerformanceWidget: React.FC<PortfolioWidgetSharedProps> = ({ markets }) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { favorites } = useMarketFavorites();
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("1M");
  const [mode, setMode] = useState<"account" | "benchmark">("account");
  const [ohlcv, setOhlcv] = useState<OhlcvResponse | null>(null);
  const [loadingChart, setLoadingChart] = useState(false);

  const benchmarkAsset = useMemo(() => {
    const firstFav = markets.find((m) => favorites.includes(m.symbol.toUpperCase()));
    return firstFav || markets.find((m) => m.symbol === "FT-CRU-WTI-CUSH") || markets[0] || null;
  }, [markets, favorites]);

  const activeSym = mode === "benchmark" && benchmarkAsset ? benchmarkAsset.symbol : "";

  useEffect(() => {
    if (!activeSym) {
      setOhlcv(null);
      setLoadingChart(false);
      return;
    }
    const controller = new AbortController();
    setOhlcv(null);
    setLoadingChart(true);
    fetchMarketOhlcv(activeSym, timeframe, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setOhlcv(res);
      })
      .catch(() => {
        if (!controller.signal.aborted) setOhlcv(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingChart(false);
      });
    return () => controller.abort();
  }, [activeSym, timeframe]);

  return (
    <div
      className={`backdrop-blur-xl p-6 lg:p-7 rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.04)] border h-full flex flex-col justify-between transition-all hover:shadow-lg ${
        darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
      }`}
    >
      <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
        <div className="flex items-center gap-3">
          <h3 className={`text-sm font-bold tracking-widest uppercase flex items-center gap-2 ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
            <Activity className="w-4 h-4 text-red-600" />
            {isEn ? "Performance Metrics" : "Métricas de Rendimiento"}
          </h3>

          <div className={`flex rounded-lg p-0.5 ${darkMode ? "bg-gray-700" : "bg-slate-100"}`}>
            <button
              type="button"
              onClick={() => setMode("account")}
              className={`px-2.5 py-1 text-[10px] font-bold uppercase rounded-md transition-colors cursor-pointer ${
                mode === "account"
                  ? darkMode
                    ? "bg-gray-600 text-white"
                    : "bg-white text-[#0D1D3A] shadow-2xs"
                  : darkMode
                  ? "text-gray-400"
                  : "text-[#646E82]"
              }`}
            >
              {isEn ? "My Account" : "Mi Cuenta"}
            </button>
            <button
              type="button"
              onClick={() => setMode("benchmark")}
              className={`px-2.5 py-1 text-[10px] font-bold uppercase rounded-md transition-colors cursor-pointer ${
                mode === "benchmark"
                  ? darkMode
                    ? "bg-gray-600 text-white"
                    : "bg-white text-[#0D1D3A] shadow-2xs"
                  : darkMode
                  ? "text-gray-400"
                  : "text-[#646E82]"
              }`}
            >
              {isEn ? "FuelTrack Benchmark" : "Benchmark FuelTrack"}
            </button>
          </div>
        </div>

        <div className={`flex p-1 rounded-xl ${darkMode ? "bg-gray-700" : "bg-slate-100"}`}>
          {(["1W", "1M", "1Y"] as ChartTimeframe[]).map((tf) => {
            const active = timeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`relative px-3.5 py-1 text-xs rounded-lg font-bold transition-colors cursor-pointer ${
                  active
                    ? darkMode
                      ? "text-white"
                      : "text-[#0D1D3A]"
                    : darkMode
                    ? "text-gray-400 hover:text-gray-200"
                    : "text-[#646E82] hover:text-[#0D1D3A]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="portfolio-perf-tf"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className={`absolute inset-0 rounded-lg shadow-2xs ${darkMode ? "bg-gray-600" : "bg-white"}`}
                  />
                )}
                <span className="relative z-10">{tf}</span>
              </button>
            );
          })}
        </div>
      </div>

      {mode === "benchmark" && benchmarkAsset ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs px-1">
            <span className={`font-semibold ${darkMode ? "text-gray-300" : "text-[#0D1D3A]"}`}>
              <span className="font-mono text-red-600 dark:text-red-400 mr-1.5">{benchmarkAsset.symbol}</span>
              {benchmarkAsset.name}
            </span>
            <span className="font-bold tabular-nums">
              {formatMarketPrice(ohlcv?.latest_price ?? benchmarkAsset.price, benchmarkAsset.unit)}{" "}
              <span className={`ml-1 ${((ohlcv?.change_pct ?? 0) >= 0) ? "text-emerald-600" : "text-red-600"}`}>
                {formatChangePct(ohlcv?.change_pct)}
              </span>
            </span>
          </div>
          <InteractivePriceChart
            symbol={benchmarkAsset.symbol}
            points={ohlcv?.points || []}
            loading={loadingChart}
            height={220}
            unit={benchmarkAsset.unit}
            accentPositive={(ohlcv?.change_pct ?? 0) >= 0}
          />
        </div>
      ) : (
        <div
          className={`h-[240px] flex flex-col items-center justify-center text-center p-6 border border-dashed rounded-2xl ${
            darkMode ? "border-gray-700 bg-gray-900/30" : "border-slate-200 bg-slate-50/70"
          }`}
        >
          <Activity className={`w-8 h-8 mb-2.5 opacity-60 ${darkMode ? "text-gray-500" : "text-slate-400"}`} />
          <p className={`text-xs font-bold ${darkMode ? "text-gray-300" : "text-[#0D1D3A]"}`}>
            {isEn ? "No active account performance history" : "Sin historial de rendimiento de cuenta activo"}
          </p>
          <p className={`text-[11px] max-w-sm mt-1 leading-relaxed ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
            {isEn
              ? "Live account returns will appear once you record funding or physical contracts. You can switch to "
              : "Los retornos reales de cuenta aparecerán cuando registres fondeo o contratos físicos. Puedes alternar a "}
            <strong>{isEn ? "FuelTrack Benchmark" : "Benchmark FuelTrack"}</strong>{" "}
            {isEn ? "above to follow live prices." : "arriba para seguir precios vivos."}
          </p>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. TrackReferenceWidget (Real Live Comparison of Starred/Benchmark Assets) */
/* -------------------------------------------------------------------------- */
export const TrackReferenceWidget: React.FC<PortfolioWidgetSharedProps> = ({
  markets,
  loadingMarkets,
  onSelectMarket,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { favorites, isFavorite, toggleFavorite, sortByFavorites } = useMarketFavorites();
  const [scopeFilter, setScopeFilter] = useState<PortfolioSourceFilter>("All Markets");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const scoped = useMemo(() => filterByPortfolioScope(markets, scopeFilter), [markets, scopeFilter]);
  const favItems = useMemo(
    () => sortByFavorites(scoped.filter((m) => favorites.includes(m.symbol.toUpperCase()))),
    [scoped, favorites, sortByFavorites]
  );
  const usingFallbackTop = favItems.length === 0;
  const rows = (usingFallbackTop ? scoped.slice(0, 5) : favItems.slice(0, 6));

  const maxAbsDelta = useMemo(() => {
    const vals = rows.map((r) => Math.abs(r.change_pct ?? 0));
    return Math.max(1, ...vals);
  }, [rows]);

  return (
    <div
      className={`backdrop-blur-xl p-6 lg:p-7 rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.04)] border h-full flex flex-col transition-all hover:shadow-lg ${
        darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
      }`}
    >
      <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
        <div>
          <h3 className={`text-sm font-bold tracking-widest uppercase flex items-center gap-2 ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
            <TrendingUp className="w-4 h-4 text-red-600" />
            {isEn ? "Track References" : "Referencias de Mercado"}
          </h3>
          <p className={`text-[10px] mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
            {usingFallbackTop
              ? isEn
                ? "Top FuelTrack benchmarks (add ★ to customize)"
                : "Top benchmarks FuelTrack (agrega ★ para personalizar)"
              : isEn
                ? `${favItems.length} tracked favorites`
                : `${favItems.length} favoritos monitoreados`}
          </p>
        </div>

        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setDropdownOpen((v) => !v)}
            className={`flex items-center gap-2 text-[10px] uppercase font-bold tracking-wider px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
              darkMode
                ? "bg-red-900/30 hover:bg-red-900/50 text-red-300 border-red-900/50"
                : "bg-red-50/80 hover:bg-red-50 text-red-600 border-red-200"
            }`}
          >
            <span>{formatScopeLabel(scopeFilter, isEn)}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${dropdownOpen ? "rotate-180" : ""}`} />
          </button>

          <AnimatePresence>
            {dropdownOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className={`absolute right-0 top-full mt-2 w-48 rounded-xl shadow-xl border py-1.5 z-40 ${
                  darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
                }`}
              >
                {FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setScopeFilter(opt);
                      setDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                      scopeFilter === opt
                        ? "text-red-600 dark:text-red-400"
                        : darkMode
                        ? "text-gray-300 hover:bg-gray-700"
                        : "text-[#646E82] hover:bg-slate-50"
                    }`}
                  >
                    {formatScopeLabel(opt, isEn)}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {loadingMarkets ? (
        <div className="space-y-3 flex-1">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-12 rounded-xl hso-skeleton" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-[#646E82] dark:text-gray-400">
          {isEn ? "No references available for this filter." : "Sin referencias disponibles para este filtro."}
        </div>
      ) : (
        <div className="space-y-3 flex-1">
          {rows.map((item) => {
            const chg = item.change_pct;
            const prevClose =
              chg !== null && chg !== undefined && 1 + chg / 100 > 0
                ? item.price / (1 + chg / 100)
                : null;
            const barWidthPct = Math.min(100, Math.max(8, (Math.abs(chg ?? 0) / maxAbsDelta) * 100));
            const isPos = (chg ?? 0) >= 0;
            const fav = isFavorite(item.symbol);
            return (
              <div
                key={item.symbol}
                role="button"
                tabIndex={0}
                onClick={() => onSelectMarket(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectMarket(item);
                  }
                }}
                className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  fav
                    ? darkMode
                      ? "bg-amber-500/5 border-amber-500/40 hover:border-amber-400/70"
                      : "bg-amber-50/35 border-amber-300/80 hover:border-amber-400"
                    : darkMode
                    ? "bg-gray-900/40 border-gray-700/80 hover:border-gray-600"
                    : "bg-slate-50/70 border-[#EAECEF] hover:bg-white hover:border-red-200"
                }`}
              >
                <div className="flex items-center justify-between gap-2.5 text-xs">
                  <div className="min-w-0 flex-1 flex items-center gap-1.5">
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => toggleFavorite(item.symbol, e)}
                      aria-label={
                        fav
                          ? isEn
                            ? "Remove from favorites"
                            : "Quitar de favoritos"
                          : isEn
                          ? "Add to favorites"
                          : "Agregar a favoritos"
                      }
                      className="p-1 -m-0.5 rounded-lg shrink-0 hover:bg-amber-500/15 hover:scale-110 transition-all cursor-pointer"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          fav ? "fill-amber-400 text-amber-500" : darkMode ? "text-gray-500" : "text-slate-300"
                        }`}
                      />
                    </button>
                    <span className="font-mono font-bold text-red-600 dark:text-red-400 shrink-0">{item.symbol}</span>
                    <span className={`font-semibold truncate ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
                      {item.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <PriceSparkline points={item.sparkline} width={64} height={22} />
                    <div className="font-mono tabular-nums text-right">
                      <span className="font-bold">{formatMarketPrice(item.price, item.unit)}</span>
                      {prevClose !== null && (
                        <span className={`ml-2 text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                          prev {formatMarketPrice(prevClose, item.unit)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${darkMode ? "bg-gray-800" : "bg-slate-200"}`}>
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${barWidthPct}%` }}
                      transition={{ duration: 0.35, ease: "easeOut" }}
                      className={`h-full rounded-full ${isPos ? "bg-emerald-500" : "bg-red-600"}`}
                    />
                  </div>
                  <span
                    className={`text-[11px] font-bold tabular-nums w-14 text-right ${
                      chg === null ? "text-slate-400" : isPos ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {formatChangePct(chg)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. WatchlistWidget (Live Starred Markets synced across the app)            */
/* -------------------------------------------------------------------------- */
export const WatchlistWidget: React.FC<PortfolioWidgetSharedProps> = ({
  markets,
  loadingMarkets,
  onSelectMarket,
  onNavigateMarkets,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { favorites, toggleFavorite, sortByFavorites } = useMarketFavorites();
  const [scopeFilter, setScopeFilter] = useState<PortfolioSourceFilter>("All Markets");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const favoriteItems = useMemo(() => {
    const starred = sortByFavorites(markets.filter((m) => favorites.includes(m.symbol.toUpperCase())));
    return filterByPortfolioScope(starred, scopeFilter);
  }, [markets, favorites, scopeFilter, sortByFavorites]);

  return (
    <div
      className={`backdrop-blur-xl p-6 lg:p-7 rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.04)] border h-full flex flex-col transition-all hover:shadow-lg ${
        darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
      }`}
    >
      <div className="flex justify-between items-center gap-2 mb-5">
        <h3 className={`text-sm font-bold tracking-widest uppercase flex items-center gap-2 ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
          <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
          {isEn ? "Watchlists" : "Lista de Seguimiento"}
        </h3>

        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setDropdownOpen((v) => !v)}
            className={`flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-wider px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
              darkMode
                ? "bg-gray-700 hover:bg-gray-600 text-gray-200 border-gray-600"
                : "bg-slate-50 hover:bg-slate-100 text-[#646E82] border-[#EAECEF]"
            }`}
          >
            <span className="max-w-[100px] truncate">{formatScopeLabel(scopeFilter, isEn)}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${dropdownOpen ? "rotate-180" : ""}`} />
          </button>

          <AnimatePresence>
            {dropdownOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className={`absolute right-0 top-full mt-2 w-44 rounded-xl shadow-xl border py-1.5 z-40 ${
                  darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
                }`}
              >
                {FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setScopeFilter(opt);
                      setDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                      scopeFilter === opt
                        ? "text-red-600 dark:text-red-400"
                        : darkMode
                        ? "text-gray-300 hover:bg-gray-700"
                        : "text-[#646E82] hover:bg-slate-50"
                    }`}
                  >
                    {formatScopeLabel(opt, isEn)}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 overflow-y-auto max-h-[290px] pr-1 pagination-thin-scroll flex-1">
        {loadingMarkets ? (
          [0, 1, 2].map((i) => <div key={i} className="h-14 rounded-xl hso-skeleton" />)
        ) : favoriteItems.length > 0 ? (
          favoriteItems.map((item) => {
            const chg = item.change_pct;
            const isUp = (chg ?? 0) >= 0;
            return (
              <div
                key={item.symbol}
                onClick={() => onSelectMarket(item)}
                className={`flex justify-between items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer ${
                  darkMode
                    ? "border-gray-700/80 bg-gray-900/40 hover:bg-gray-700/60"
                    : "border-[#EAECEF] bg-slate-50/70 hover:bg-white hover:shadow-xs"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={(e) => toggleFavorite(item.symbol, e)}
                    title={isEn ? "Remove from Watchlist" : "Quitar de Watchlist"}
                    className="shrink-0 hover:scale-110 transition-transform cursor-pointer"
                  >
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                  </button>
                  <div className="min-w-0">
                    <p className={`text-xs font-mono font-bold truncate ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {item.symbol}
                    </p>
                    <p className={`text-[11px] truncate ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {item.name}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <PriceSparkline points={item.sparkline} width={58} height={22} />
                  <div className="text-right tabular-nums">
                    <p className={`text-xs font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {formatMarketPrice(item.price, item.unit)}
                    </p>
                    <p
                      className={`text-[11px] font-bold ${
                        chg === null ? "text-slate-400" : isUp ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {formatChangePct(chg)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-4">
            <Star className={`w-7 h-7 mb-2 opacity-30 ${darkMode ? "text-gray-400" : "text-slate-400"}`} />
            <p className={`text-xs font-semibold ${darkMode ? "text-gray-300" : "text-[#0D1D3A]"}`}>
              {isEn ? "Your Watchlist is empty" : "Tu Watchlist está vacía"}
            </p>
            <p className={`text-[11px] mt-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {isEn
                ? "Click ★ on any Oil & Gas asset to monitor it here."
                : "Haz clic en ★ en cualquier activo Oil & Gas para monitorearlo aquí."}
            </p>
            <button
              type="button"
              onClick={onNavigateMarkets}
              className="mt-3 px-3 py-1.5 rounded-xl bg-red-600/10 hover:bg-red-600 text-red-600 hover:text-white dark:text-red-300 text-xs font-bold transition-colors cursor-pointer"
            >
              {isEn ? "Explore Markets" : "Explorar Mercados"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. TransactionHistoryWidget (Platform Pills + Zero-Mock History Table)     */
/* -------------------------------------------------------------------------- */
interface SavedTrade {
  id: string;
  type: string;
  asset: string;
  amount: string;
  price: string;
  platform: string;
  date: string;
}

export const TransactionHistoryWidget: React.FC<PortfolioWidgetSharedProps> = () => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const [platformFilter, setPlatformFilter] = useState<"All" | "Physical" | "Trading" | "P2P">("All");

  const transactions = useMemo<SavedTrade[]>(() => {
    try {
      const raw = localStorage.getItem("hso_tradeHistory");
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const list = parsed.map((tx: any, idx: number) => ({
        id: String(tx.id || idx),
        type: String(tx.side || tx.type || "ORDER"),
        asset: String(tx.asset || tx.symbol || "—"),
        amount: String(tx.amount || "—"),
        price: tx.price ? `$${Number(tx.price).toFixed(2)}` : "—",
        platform: String(tx.platform || "Trading"),
        date: tx.time ? new Date(tx.time).toLocaleDateString() : "—",
      }));
      if (platformFilter === "All") return list;
      return list.filter((tx) => tx.platform.toLowerCase() === platformFilter.toLowerCase());
    } catch {
      return [];
    }
  }, [platformFilter]);

  return (
    <div
      className={`backdrop-blur-xl p-6 lg:p-7 rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.04)] border h-full flex flex-col transition-all hover:shadow-lg ${
        darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
      }`}
    >
      <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
        <h3 className={`text-sm font-bold tracking-widest uppercase flex items-center gap-2 ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
          <Clock className="w-4 h-4 text-red-600" />
          {isEn ? "Transaction History" : "Historial de Transacciones"}
        </h3>

        <div className={`flex p-1 rounded-xl ${darkMode ? "bg-gray-700" : "bg-slate-100"}`}>
          {(["All", "Physical", "Trading", "P2P"] as const).map((f) => {
            const active = platformFilter === f;
            const label =
              f === "All"
                ? isEn
                  ? "All Platforms"
                  : "Todas las Plataformas"
                : f === "Physical"
                  ? isEn
                    ? "Physical"
                    : "Físico"
                  : f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setPlatformFilter(f)}
                className={`relative px-3.5 py-1 text-[10px] uppercase tracking-wider rounded-lg font-bold transition-colors cursor-pointer ${
                  active
                    ? darkMode
                      ? "text-white"
                      : "text-[#0D1D3A]"
                    : darkMode
                    ? "text-gray-400 hover:text-gray-200"
                    : "text-[#646E82] hover:text-[#0D1D3A]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="portfolio-history-filter"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className={`absolute inset-0 rounded-lg shadow-2xs ${darkMode ? "bg-gray-600" : "bg-white"}`}
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-separate border-spacing-y-2">
          <thead>
            <tr className={`text-[10px] uppercase tracking-wider ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              <th className="py-2 px-4 font-bold">{isEn ? "Type" : "Tipo"}</th>
              <th className="py-2 px-4 font-bold">{isEn ? "Asset" : "Activo"}</th>
              <th className="py-2 px-4 font-bold">{isEn ? "Amount" : "Cantidad"}</th>
              <th className="py-2 px-4 font-bold">{isEn ? "Price" : "Precio"}</th>
              <th className="py-2 px-4 font-bold">{isEn ? "Platform" : "Plataforma"}</th>
              <th className="py-2 px-4 font-bold">{isEn ? "Date" : "Fecha"}</th>
            </tr>
          </thead>
          <tbody>
            {transactions.length > 0 ? (
              transactions.map((tx) => (
                <tr
                  key={tx.id}
                  className={`transition-all rounded-xl text-xs ${
                    darkMode ? "bg-gray-700/50 hover:bg-gray-700" : "bg-slate-50/70 hover:bg-white hover:shadow-xs"
                  }`}
                >
                  <td className="py-3 px-4 rounded-l-xl">
                    <span className="px-2.5 py-1 text-[10px] rounded-full font-bold uppercase bg-emerald-500/12 text-emerald-600 dark:text-emerald-300">
                      {tx.type}
                    </span>
                  </td>
                  <td className={`py-3 px-4 font-bold ${darkMode ? "text-gray-100" : "text-[#0D1D3A]"}`}>{tx.asset}</td>
                  <td className={`py-3 px-4 tabular-nums ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>{tx.amount}</td>
                  <td className={`py-3 px-4 font-semibold tabular-nums ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>{tx.price}</td>
                  <td className="py-3 px-4">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${darkMode ? "bg-gray-600 text-gray-200" : "bg-slate-200/70 text-[#0D1D3A]"}`}>
                      {tx.platform}
                    </span>
                  </td>
                  <td className={`py-3 px-4 rounded-r-xl tabular-nums ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>{tx.date}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="py-10 text-center">
                  <div className="flex flex-col items-center justify-center text-[#646E82] dark:text-gray-400">
                    <Layers className="w-7 h-7 mb-2 opacity-30" />
                    <p className="text-xs font-semibold">
                      {isEn ? "No recent transactions found." : "No se encontraron transacciones recientes."}
                    </p>
                    <p className="text-[11px] mt-1 opacity-75">
                      {isEn
                        ? "Your physical shipments, desk trades, and settlements will appear here in real time."
                        : "Tus envíos físicos, operaciones y liquidaciones se registrarán aquí en tiempo real."}
                    </p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
