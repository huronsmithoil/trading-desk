import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  Droplets,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  TrendingUp,
  X,
} from "lucide-react";
import CommodityWorkspacePanel from "./CommodityWorkspacePanel";
import PriceSparkline from "./PriceSparkline";
import {
  MarketItem,
  MarketOverviewResponse,
  MarketScope,
  fetchMarketsOverview,
  formatChangePct,
  formatMarketPrice,
} from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";
import { useMarketFavorites } from "../../hooks/useMarketFavorites";

interface MarketsExplorerPanelProps {
  initialScope: MarketScope;
  title: string;
  subtitle: string;
  askMarketMode?: boolean;
  onSelectForChart: (item: MarketItem) => void;
  onOpenInTrading?: (item: MarketItem) => void;
}

const MarketsExplorerPanel: React.FC<MarketsExplorerPanelProps> = ({
  initialScope,
  title,
  subtitle,
  askMarketMode = false,
  onSelectForChart,
  onOpenInTrading,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { isFavorite, toggleFavorite, sortByFavorites } = useMarketFavorites();
  const [scope, setScope] = useState<MarketScope>(initialScope);
  const [modeChosen, setModeChosen] = useState<boolean>(!askMarketMode);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<MarketOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  // Isolated Single-Commodity Dynamic Workspace (Velas + Envío Promedio + Papers)
  const [isolatedAsset, setIsolatedAsset] = useState<MarketItem | null>(null);
  const [isolatedTab, setIsolatedTab] = useState<"shipping" | "papers">("shipping");

  useEffect(() => {
    setScope(initialScope);
    setModeChosen(!askMarketMode);
    setCategory("All");
    setIsolatedAsset(null);
  }, [initialScope, askMarketMode]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetchMarketsOverview({
          scope,
          category: category === "__FAVORITES__" ? "All" : category,
          search,
          limit: 300,
        });
        if (!active) return;
        setData(res);
        setIsolatedAsset((prev) => {
          if (!prev) return null;
          return res.items.find((x) => x.symbol === prev.symbol) || prev;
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

  const favCount = useMemo(
    () => (data?.items || []).filter((m) => isFavorite(m.symbol)).length,
    [data?.items, isFavorite]
  );

  const displayedItems = useMemo(() => {
    const items = data?.items || [];
    const scoped = category === "__FAVORITES__" ? items.filter((m) => isFavorite(m.symbol)) : items;
    return sortByFavorites(scoped);
  }, [data?.items, category, isFavorite, sortByFavorites]);

  const categories = ["All", "__FAVORITES__", ...(data?.categories || [])];

  const handleChooseMode = (nextScope: MarketScope) => {
    setScope(nextScope);
    setCategory("All");
    setModeChosen(true);
  };

  const isolateCommodity = (item: MarketItem, preferredTab: "shipping" | "papers" = "papers") => {
    setIsolatedTab(preferredTab);
    setIsolatedAsset(item);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  if (isolatedAsset) {
    return (
      <CommodityWorkspacePanel
        asset={isolatedAsset}
        allItems={data?.items || []}
        defaultTab={isolatedTab}
        onBack={() => setIsolatedAsset(null)}
        onSelectAsset={(nextItem) => isolateCommodity(nextItem)}
        onOpenInHome={onSelectForChart}
        onOpenInTrading={onOpenInTrading || onSelectForChart}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Dual Market Mode Gate / Prompt: Digital (Papers — All 156) vs Physical (Oil & Gas — 92) */}
      {askMarketMode && (
        <div
          className={`p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] ${
            darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isEn ? "Market Modality Selection" : "Selección de Modalidad de Mercado"}</span>
              </div>
              <h3 className={`text-base sm:text-lg font-bold mt-0.5 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                {isEn ? "Which market would you like to trade or quote today?" : "¿Qué mercado deseas operar o cotizar hoy?"}
              </h3>
            </div>
            {modeChosen && (
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                {isEn ? "Active: " : "Activo: "}
                {scope === "physical"
                  ? isEn
                    ? "Physical Market (Oil & Gas)"
                    : "Mercado Físico (Oil & Gas)"
                  : isEn
                  ? "Digital / Paper Market (Full Catalog)"
                  : "Mercado Digital / Papers (Completo)"}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => handleChooseMode("all")}
              className={`group text-left p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                modeChosen && scope === "all"
                  ? "border-red-600 bg-red-600/6 shadow-[0_6px_24px_rgba(220,38,38,0.10)]"
                  : darkMode
                  ? "border-gray-700 bg-gray-900/50 hover:border-red-500/60"
                  : "border-[#EAECEF] bg-slate-50/70 hover:border-red-300"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-600/12 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div>
                    <div className={`text-sm font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {isEn ? "Digital Market (Papers — Full Catalog)" : "Mercado Digital (Papers — Catálogo Completo)"}
                    </div>
                    <div className={`text-xs mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isEn
                        ? "Includes Oil & Gas, Refined Distillates, Gasoline, Jet Fuel, Bunkers, Biofuels, Metals, Spreads, and Macro FX."
                        : "Integra Oil & Gas + Destilados, Gasolinas, Jet Fuel, Bunkers, Biofuels, Metales, Spreads y Macro FX."}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-red-600 text-white shrink-0 tabular-nums">
                  {data?.counts.all ?? "—"}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleChooseMode("physical")}
              className={`group text-left p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                modeChosen && scope === "physical"
                  ? "border-emerald-600 bg-emerald-500/8 shadow-[0_6px_24px_rgba(16,185,129,0.10)]"
                  : darkMode
                  ? "border-gray-700 bg-gray-900/50 hover:border-emerald-500/60"
                  : "border-[#EAECEF] bg-slate-50/70 hover:border-emerald-300"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Droplets className="w-5 h-5" />
                  </div>
                  <div>
                    <div className={`text-sm font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {isEn ? "Physical Market (Oil & Gas Physical)" : "Mercado Físico (Oil & Gas Physical)"}
                    </div>
                    <div className={`text-xs mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {isEn
                        ? "Exclusively physical crudes and natural gas/NGL streams eligible for physical delivery with Incoterms 2020, °API, and Hub specs."
                        : "Exclusivamente crudos físicos y gas natural/NGLs elegibles para envío físico con Incoterms 2020, °API y Hub."}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-600 text-white shrink-0 tabular-nums">
                  {data?.counts.physical ?? 92}
                </span>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Compact KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { id: "phys", label: isEn ? "Physical Oil & Gas" : "Físicos Oil & Gas", value: data?.counts.physical ?? "—", accent: "text-emerald-600 dark:text-emerald-400" },
          { id: "crude", label: isEn ? "Crude Oil" : "Crudo (Crude Oil)", value: data?.counts.crude_oil ?? "—", accent: "text-[#0D1D3A] dark:text-white" },
          { id: "gas", label: isEn ? "Natural Gas & NGLs" : "Gas Natural y NGLs", value: data?.counts.natural_gas ?? "—", accent: "text-[#0D1D3A] dark:text-white" },
          { id: "all", label: isEn ? "Full Digital Catalog" : "Digital Completo", value: data?.counts.all ?? "—", accent: "text-red-600 dark:text-red-400" },
        ].map((stat) => (
          <div
            key={stat.id}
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
                {subtitle} &bull; FuelTrack {data?.source_status || "—"} &bull; {displayedItems.length}{" "}
                {isEn ? "assets displayed" : "activos mostrados"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Physical vs Digital Segmented Toggle */}
            <div
              className={`inline-flex p-1 rounded-xl border ${
                darkMode ? "bg-gray-900 border-gray-700" : "bg-slate-100 border-slate-200"
              }`}
            >
              {(
                [
                  { key: "physical" as MarketScope, label: `${isEn ? "Physical" : "Físico"} (${data?.counts.physical ?? "—"})` },
                  { key: "all" as MarketScope, label: `Digital (${data?.counts.all ?? "—"})` },
                ]
              ).map((opt) => {
                const active = scope === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleChooseMode(opt.key)}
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
              title={isEn ? "Refresh FuelTrack catalog" : "Actualizar catálogo FuelTrack"}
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
              const isFavTab = cat === "__FAVORITES__";
              const label = isFavTab
                ? `${isEn ? "Favorites" : "Favoritos"} (${favCount})`
                : cat === "All"
                ? isEn
                  ? "All"
                  : "Todos"
                : cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                    active
                      ? isFavTab
                        ? "bg-amber-500 text-slate-950"
                        : "bg-[#0D1D3A] text-white dark:bg-red-600"
                      : isFavTab
                      ? darkMode
                        ? "bg-amber-500/10 border border-amber-500/35 text-amber-300 hover:bg-amber-500/20"
                        : "bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100"
                      : darkMode
                      ? "bg-gray-700 text-gray-300 hover:bg-gray-600"
                      : "bg-gray-100 text-[#646E82] hover:bg-gray-200"
                  }`}
                >
                  {isFavTab && <Star className="w-3 h-3 fill-current shrink-0" />}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-[#646E82] dark:text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? "Search ticker, stream, hub, or country..." : "Buscar ticker, stream, hub o país..."}
              className={`w-full pl-9 pr-8 py-2.5 text-xs font-medium rounded-xl border transition-all focus:outline-none focus:ring-2 focus:ring-red-500/30 ${
                darkMode
                  ? "bg-gray-900 border-gray-700 text-white placeholder:text-gray-500 focus:border-red-500"
                  : "bg-slate-50/90 border-[#EAECEF] text-[#0D1D3A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#0D1D3A]/40 shadow-2xs"
              }`}
            />
            {search.trim().length > 0 && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label={isEn ? "Clear search" : "Limpiar búsqueda"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-gray-400 hover:text-red-500 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Institutional Table with 1:1 1M Sparklines + Dynamic Commodity Isolation */}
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
        ) : !displayedItems.length ? (
          <div className="p-10 text-center text-sm text-[#646E82] dark:text-gray-400">
            {isEn ? "No markets found for this selection." : "No se encontraron mercados para esta selección."}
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
                  <th className="py-3 px-4 font-bold w-[15%]">Ticker / Stream</th>
                  <th className="py-3 px-4 font-bold w-[26%]">{isEn ? "Description" : "Descripción"}</th>
                  <th className="py-3 px-4 font-bold w-[11%]">{isEn ? "Modality" : "Modalidad"}</th>
                  <th className="py-3 px-4 font-bold w-[11%]">{isEn ? "Category" : "Categoría"}</th>
                  <th className="py-3 px-4 font-bold text-center w-[9%]">{isEn ? "Trend" : "Tendencia"}</th>
                  <th className="py-3 px-4 font-bold text-right w-[11%]">{isEn ? "FuelTrack Price" : "Precio FuelTrack"}</th>
                  <th className="py-3 px-4 font-bold text-right w-[7%]">{isEn ? "Chg %" : "Var %"}</th>
                  <th className="py-3 px-4 font-bold text-right w-[10%]">{isEn ? "Action" : "Acción"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-gray-700/70 text-xs">
                {displayedItems.map((item) => {
                  const chg = item.change_pct;
                  const hasChg = chg !== null && chg !== undefined;
                  const isPos = (chg ?? 0) >= 0;
                  const fav = isFavorite(item.symbol);
                  return (
                    <tr
                      key={item.symbol}
                      onClick={() => isolateCommodity(item)}
                      className={`cursor-pointer transition-colors ${
                        fav
                          ? darkMode
                            ? "bg-amber-500/5 hover:bg-amber-500/12"
                            : "bg-amber-50/40 hover:bg-amber-50/75"
                          : darkMode
                          ? "hover:bg-gray-700/40"
                          : "hover:bg-slate-50/90"
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-bold whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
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
                            title={
                              fav
                                ? isEn
                                  ? "Remove from favorites"
                                  : "Quitar de favoritos"
                                : isEn
                                ? "Add to favorites"
                                : "Agregar a favoritos"
                            }
                            className="p-1.5 -m-1 rounded-lg shrink-0 hover:bg-amber-500/15 hover:scale-110 transition-all cursor-pointer"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                fav
                                  ? "fill-amber-400 text-amber-500"
                                  : darkMode
                                  ? "text-gray-500 hover:text-amber-400"
                                  : "text-slate-300 hover:text-amber-500"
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
                            {isEn ? "Physical Eligible" : "Físico Elegible"}
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                              darkMode ? "bg-gray-700 text-gray-300" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            Digital / Paper
                          </span>
                        )}
                      </td>
                      <td className={`py-3 px-4 whitespace-nowrap ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
                        {item.category}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex justify-center">
                          <PriceSparkline
                            points={item.sparkline}
                            width={78}
                            height={24}
                          />
                        </div>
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
                              isolateCommodity(item, "papers");
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-bold transition-colors cursor-pointer ${
                              darkMode
                                ? "bg-gray-900 border-gray-700 text-gray-100 hover:border-red-500/60"
                                : "bg-slate-50 border-[#EAECEF] text-[#0D1D3A] hover:bg-[#0D1D3A] hover:text-white"
                            }`}
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                            <span>{isEn ? "More Options" : "Más Opciones"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onOpenInTrading) {
                                onOpenInTrading(item);
                              } else {
                                onSelectForChart(item);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600/12 hover:bg-red-600 text-red-600 hover:text-white dark:text-red-300 dark:hover:text-white font-bold transition-colors cursor-pointer"
                          >
                            <TrendingUp className="w-3 h-3" />
                            <span>Trading</span>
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
