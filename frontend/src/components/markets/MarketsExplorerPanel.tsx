import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, ChevronDown, ChevronUp, Droplets, Layers, RefreshCw, Search, ShieldCheck, Star } from "lucide-react";
import InteractivePriceChart from "./InteractivePriceChart";
import {
  ChartTimeframe,
  MarketItem,
  MarketOverviewResponse,
  MarketScope,
  OhlcvResponse,
  fetchMarketOhlcv,
  fetchMarketsOverview,
  formatChangePct,
  formatMarketPrice,
} from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useMarketFavorites } from "../../hooks/useMarketFavorites";

interface MarketsExplorerPanelProps {
  initialScope: MarketScope;
  title: string;
  subtitle: string;
  onSelectForChart: (item: MarketItem) => void;
}

const MarketsExplorerPanel: React.FC<MarketsExplorerPanelProps> = ({
  initialScope,
  title,
  subtitle,
  onSelectForChart,
}) => {
  const { darkMode } = useTheme();
  const { isFavorite, toggleFavorite } = useMarketFavorites();
  const [scope, setScope] = useState<MarketScope>(initialScope);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<MarketOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  // Inline Quick Chart Preview state (strict reset on row/timeframe switch)
  const [previewItem, setPreviewItem] = useState<MarketItem | null>(null);
  const [previewTf, setPreviewTf] = useState<ChartTimeframe>("1M");
  const [previewOhlcv, setPreviewOhlcv] = useState<OhlcvResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    setScope(initialScope);
    setCategory("All");
    setPreviewItem(null);
    setPreviewOhlcv(null);
  }, [initialScope]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetchMarketsOverview({
          scope,
          category,
          search,
          limit: 300,
        });
        if (!active) return;
        setData(res);
        setPreviewItem((prev) => {
          if (!prev) return null;
          return res.items.find((x) => x.symbol === prev.symbol) || null;
        });
      } catch {
        if (active) setData(null);
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [scope, category, search, refreshTick]);

  const previewSymbol = previewItem?.symbol || "";
  useEffect(() => {
    if (!previewSymbol) {
      setPreviewOhlcv(null);
      setPreviewLoading(false);
      return;
    }
    const controller = new AbortController();
    setPreviewOhlcv(null);
    setPreviewLoading(true);

    fetchMarketOhlcv(previewSymbol, previewTf, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setPreviewOhlcv(res);
      })
      .catch((err) => {
        if (!controller.signal.aborted && err?.name !== "CanceledError") {
          setPreviewOhlcv(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPreviewLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [previewSymbol, previewTf, refreshTick]);

  const previewStats = useMemo(() => {
    const pts = previewOhlcv?.points || [];
    if (!pts.length) return null;
    const high = Math.max(...pts.map((p) => p.high));
    const low = Math.min(...pts.map((p) => p.low));
    const ret = previewOhlcv?.change_pct ?? null;
    return { high, low, ret, count: pts.length, start: pts[0].date, end: pts[pts.length - 1].date };
  }, [previewOhlcv]);

  const categories = ["All", ...(data?.categories || [])];

  return (
    <div className="flex flex-col gap-5">
      {/* Compact KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { label: "Físicos Oil & Gas", value: data?.counts.physical ?? "—", accent: "text-emerald-600 dark:text-emerald-400" },
          { label: "Crude Oil", value: data?.counts.crude_oil ?? "—", accent: "text-[#0D1D3A] dark:text-white" },
          { label: "Natural Gas & NGLs", value: data?.counts.natural_gas ?? "—", accent: "text-[#0D1D3A] dark:text-white" },
          { label: "Catálogo Completo", value: data?.counts.all ?? "—", accent: "text-red-600 dark:text-red-400" },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`px-4 py-3 rounded-2xl border shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
            }`}
          >
            <span className={`text-xs font-semibold ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {stat.label}
            </span>
            <span className={`text-lg font-bold tabular-nums ${stat.accent}`}>{stat.value}</span>
          </div>
        ))}
      </div>

      {/* Scope & Filters Card */}
      <div
        className={`p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col gap-4 ${
          darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center">
              {scope === "physical" ? <Droplets className="w-5 h-5" /> : <Layers className="w-5 h-5" />}
            </div>
            <div>
              <h2 className={`text-lg font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>{title}</h2>
              <p className={`text-xs ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                {subtitle} &bull; FuelTrack {data?.source_status || "—"} &bull; {data?.counts.filtered ?? 0} activos mostrados
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Physical vs All Segmented Toggle */}
            <div
              className={`inline-flex p-1 rounded-xl border ${
                darkMode ? "bg-gray-900 border-gray-700" : "bg-slate-100 border-slate-200"
              }`}
            >
              {(
                [
                  { key: "physical" as MarketScope, label: `Físicos (${data?.counts.physical ?? "—"})` },
                  { key: "all" as MarketScope, label: `Todos (${data?.counts.all ?? "—"})` },
                ]
              ).map((opt) => {
                const active = scope === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setScope(opt.key);
                      setCategory("All");
                    }}
                    className={`relative px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? "text-white"
                        : darkMode
                        ? "text-gray-300 hover:text-white"
                        : "text-[#646E82] hover:text-[#0D1D3A]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="explorer-scope-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-red-600"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              title="Actualizar catálogo FuelTrack"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? "border-gray-700 text-gray-200 hover:bg-gray-700"
                  : "border-[#EAECEF] text-[#0D1D3A] hover:bg-slate-50"
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Category Chips + Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-[#0D1D3A] text-white dark:bg-red-600"
                      : darkMode
                      ? "bg-gray-700 text-gray-300 hover:bg-gray-600"
                      : "bg-gray-100 text-[#646E82] hover:bg-gray-200"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticker, stream, hub..."
              className={`w-full pl-8 pr-3 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-red-500/35 ${
                darkMode
                  ? "bg-gray-700 border-gray-600 text-white placeholder:text-gray-400"
                  : "bg-gray-50 border-gray-200 text-[#0D1D3A] placeholder:text-gray-400"
              }`}
            />
          </div>
        </div>
      </div>

      {/* Inline Expandable Quick Chart Preview */}
      <AnimatePresence>
        {previewItem && (
          <motion.div
            key={previewItem.symbol}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className={`p-5 rounded-2xl border shadow-[0_8px_24px_rgba(13,29,58,0.06)] flex flex-col gap-4 ${
              darkMode ? "bg-gray-800 border-red-500/40" : "bg-white border-red-200"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-red-600 dark:text-red-400">
                    {previewItem.symbol}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      previewItem.is_physical_eligible
                        ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                        : darkMode
                        ? "bg-gray-700 text-gray-300"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {previewItem.is_physical_eligible ? "Físico Elegible" : "Referencia"}
                  </span>
                </div>
                <h3 className={`text-base font-bold mt-0.5 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                  {previewItem.name}
                </h3>
                <div className="flex flex-wrap items-center gap-3 mt-1 text-xs">
                  <span className="font-bold tabular-nums text-lg">
                    {formatMarketPrice(previewItem.price, previewItem.unit)}{" "}
                    <span className={`text-[11px] font-normal ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {previewItem.unit}
                    </span>
                  </span>
                  {previewItem.change_pct !== null && (
                    <span
                      className={`font-bold tabular-nums px-2 py-0.5 rounded-full text-[11px] ${
                        previewItem.change_pct >= 0
                          ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                          : "bg-red-500/12 text-red-600 dark:text-red-400"
                      }`}
                    >
                      {formatChangePct(previewItem.change_pct)} (24h)
                    </span>
                  )}
                  {previewStats && (
                    <span className={`text-[11px] tabular-nums ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      High: <strong>{formatMarketPrice(previewStats.high, previewItem.unit)}</strong> &bull; Low:{" "}
                      <strong>{formatMarketPrice(previewStats.low, previewItem.unit)}</strong> &bull; {previewTf}:{" "}
                      <strong>{formatChangePct(previewStats.ret)}</strong> ({previewStats.count} pts)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1">
                  {(["1W", "1M", "3M", "1Y", "ALL"] as ChartTimeframe[]).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setPreviewTf(tf)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        previewTf === tf
                          ? "bg-red-600 text-white"
                          : darkMode
                          ? "text-gray-300 hover:bg-gray-700"
                          : "text-[#646E82] hover:bg-slate-100"
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => onSelectForChart(previewItem)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0D1D3A] hover:bg-[#152c54] dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  <span>Abrir en Home</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <InteractivePriceChart
              symbol={previewItem.symbol}
              points={previewOhlcv?.points || []}
              loading={previewLoading}
              height={220}
              unit={previewItem.unit}
              accentPositive={(previewStats?.ret ?? previewItem.change_pct ?? 0) >= 0}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Institutional Table */}
      <div
        className={`rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden ${
          darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
        }`}
      >
        {loading ? (
          <div className="p-5 space-y-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 w-full rounded-xl hso-skeleton" />
            ))}
          </div>
        ) : !data?.items.length ? (
          <div className="p-10 text-center text-sm text-[#646E82] dark:text-gray-400">
            No se encontraron mercados para esta selección.
          </div>
        ) : (
          <div className="overflow-x-auto pagination-thin-scroll">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  className={`text-[11px] uppercase tracking-wider border-b ${
                    darkMode
                      ? "bg-gray-900/50 border-gray-700 text-gray-400"
                      : "bg-slate-50 border-[#EAECEF] text-[#646E82]"
                  }`}
                >
                  <th className="py-3 px-4 font-bold">Ticker / Stream</th>
                  <th className="py-3 px-4 font-bold">Descripción</th>
                  <th className="py-3 px-4 font-bold">Modalidad</th>
                  <th className="py-3 px-4 font-bold">Categoría</th>
                  <th className="py-3 px-4 font-bold text-right">Precio FuelTrack</th>
                  <th className="py-3 px-4 font-bold text-right">Var %</th>
                  <th className="py-3 px-4 font-bold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-gray-700/70 text-xs">
                {data.items.map((item) => {
                  const isPreview = previewItem?.symbol === item.symbol;
                  const chg = item.change_pct;
                  const hasChg = chg !== null && chg !== undefined;
                  const isPos = (chg ?? 0) >= 0;
                  return (
                    <tr
                      key={item.symbol}
                      onClick={() => setPreviewItem((curr) => (curr?.symbol === item.symbol ? null : item))}
                      className={`cursor-pointer transition-colors ${
                        isPreview
                          ? darkMode
                            ? "bg-red-900/20"
                            : "bg-red-50/60"
                          : darkMode
                          ? "hover:bg-gray-700/40"
                          : "hover:bg-slate-50/90"
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-bold whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(item.symbol, e)}
                            title={isFavorite(item.symbol) ? "Quitar de favoritos" : "Agregar a Watchlist"}
                            className="shrink-0 hover:scale-110 transition-transform cursor-pointer"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                isFavorite(item.symbol)
                                  ? "fill-amber-400 text-amber-500"
                                  : darkMode
                                  ? "text-gray-600 hover:text-amber-400"
                                  : "text-slate-300 hover:text-amber-400"
                              }`}
                            />
                          </button>
                          <span className={darkMode ? "text-white" : "text-[#0D1D3A]"}>{item.symbol}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className={`font-semibold ${darkMode ? "text-gray-100" : "text-[#0D1D3A]"}`}>
                          {item.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px]">
                          <span className={darkMode ? "text-gray-400" : "text-[#646E82]"}>
                            {item.source}
                            {item.basin_hub ? ` • ${item.basin_hub}` : ""}
                          </span>
                          {item.api_gravity !== null && (
                            <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-gray-700 text-[#0D1D3A] dark:text-gray-200 font-medium tabular-nums">
                              {item.api_gravity}° API
                            </span>
                          )}
                          {item.sulfur_pct !== null && (
                            <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-gray-700 text-[#0D1D3A] dark:text-gray-200 font-medium tabular-nums">
                              {item.sulfur_pct}% S
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {item.is_physical_eligible ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                            <ShieldCheck className="w-3 h-3" />
                            Físico Elegible
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                              darkMode ? "bg-gray-700 text-gray-300" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            Referencia
                          </span>
                        )}
                      </td>
                      <td className={`py-3 px-4 whitespace-nowrap ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
                        {item.category}
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap">
                        <span>{formatMarketPrice(item.price, item.unit)}</span>
                        <span className={`ml-1 text-[10px] font-normal ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                          {item.unit}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap ${
                          !hasChg
                            ? darkMode
                              ? "text-gray-500"
                              : "text-slate-400"
                            : isPos
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatChangePct(chg)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewItem((curr) => (curr?.symbol === item.symbol ? null : item));
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                              isPreview
                                ? "bg-red-600 text-white"
                                : darkMode
                                ? "bg-gray-700 text-gray-200 hover:bg-gray-600"
                                : "bg-slate-100 text-[#0D1D3A] hover:bg-slate-200"
                            }`}
                          >
                            <span>Preview</span>
                            {isPreview ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectForChart(item);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600/10 hover:bg-red-600 text-red-600 hover:text-white dark:text-red-300 dark:hover:text-white font-semibold transition-colors cursor-pointer"
                          >
                            <span>Home</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default MarketsExplorerPanel;
