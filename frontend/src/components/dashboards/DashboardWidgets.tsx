import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle,
  Clock,
  CreditCard,
  FileSpreadsheet,
  MoreHorizontal,
  PieChart as PieChartIcon,
  Shield,
  Star,
  TrendingUp,
} from "lucide-react";
import { DashboardSectionKey } from "../../layouts/DashboardLayout";
import { MarketItem, formatChangePct, formatMarketPrice } from "../../services/marketApi";
import PriceSparkline from "../markets/PriceSparkline";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { useMarketFavorites } from "../../hooks/useMarketFavorites";
import { usePapersRegistry } from "../../hooks/usePapersRegistry";

export interface DashboardWidgetSharedProps {
  markets: MarketItem[];
  loadingMarkets: boolean;
  onSelectMarket: (item: MarketItem) => void;
  onNavigateSection: (section: DashboardSectionKey) => void;
}

const PAPERS_PALETTE = ["#F59E0B", "#EF4444", "#8B5CF6", "#3B82F6", "#10B981", "#EC4899"];

/* -------------------------------------------------------------------------- */
/* 1. PapersAllocationWidget (2-Col Span — Replaces Finance Allocation)       */
/* -------------------------------------------------------------------------- */
export const PapersAllocationWidget: React.FC<DashboardWidgetSharedProps> = ({
  markets,
  onNavigateSection,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { papers } = usePapersRegistry();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const allocation = useMemo(() => {
    if (!papers.length) return { totalNotional: 0, slices: [] as Array<{ symbol: string; name: string; notional: number; pct: number; color: string; strokeDasharray: string; strokeDashoffset: number }> };

    const bySym = new Map<string, { symbol: string; name: string; notional: number }>();
    for (const p of papers) {
      const mkt = markets.find((m) => m.symbol.toUpperCase() === p.symbol.toUpperCase());
      const livePrice = mkt?.price ?? p.entry_price;
      const notional = Math.max(0, Number(p.quantity) * Number(livePrice));
      const key = p.symbol.toUpperCase();
      const prev = bySym.get(key);
      if (prev) {
        prev.notional += notional;
      } else {
        bySym.set(key, { symbol: p.symbol, name: p.name, notional });
      }
    }

    const sorted = Array.from(bySym.values())
      .sort((a, b) => b.notional - a.notional)
      .slice(0, 6);
    const totalNotional = sorted.reduce((acc, s) => acc + s.notional, 0);
    const circumference = 2 * Math.PI * 38;
    const gap = sorted.length > 1 ? 3.5 : 0;
    let offsetAcc = 0;

    const slices = sorted.map((s, idx) => {
      const weight = totalNotional > 0 ? s.notional / totalNotional : 0;
      const dash = Math.max(0, weight * circumference - gap);
      const item = {
        symbol: s.symbol,
        name: s.name,
        notional: s.notional,
        pct: weight * 100,
        color: PAPERS_PALETTE[idx % PAPERS_PALETTE.length],
        strokeDasharray: `${dash} ${circumference}`,
        strokeDashoffset: -offsetAcc,
      };
      offsetAcc += weight * circumference;
      return item;
    });

    return { totalNotional, slices };
  }, [papers, markets]);

  const hoveredSlice = hoveredIdx !== null ? allocation.slices[hoveredIdx] : null;

  return (
    <div
      className={`p-6 lg:p-7 rounded-2xl h-full flex flex-col justify-between transition-all hover:-translate-y-0.5 ${
        darkMode
          ? "bg-gray-800/90 backdrop-blur-md border border-gray-700"
          : "bg-white shadow-[0_6px_24px_rgba(13,29,58,0.05)] border border-[#EAECEF]"
      }`}
    >
      <div className="flex justify-between items-start gap-4 mb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={`text-sm font-bold tracking-wider uppercase ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
              {isEn ? "Papers Allocation" : "Distribución Papers"}
            </h3>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigateSection("Portfolio");
              }}
              className={`text-[10px] px-2.5 py-0.5 rounded-full font-medium transition-colors cursor-pointer ${
                darkMode
                  ? "bg-gray-800 text-gray-300 hover:bg-gray-700"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {isEn ? "Go to Portfolio →" : "Ir al Portafolio →"}
            </button>
          </div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className={`text-3xl font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
              ${allocation.totalNotional.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span
              className={`text-xs font-semibold flex items-center gap-1 ${
                papers.length > 0 ? "text-emerald-500" : darkMode ? "text-gray-400" : "text-[#646E82]"
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              {papers.length > 0
                ? `${papers.length} ${isEn ? "Active" : "Activos"}`
                : isEn
                ? "No records"
                : "Sin registros"}
            </span>
          </div>
        </div>

        <div className={`p-3 rounded-xl shrink-0 ${darkMode ? "bg-gray-700 text-red-400" : "bg-red-50 text-red-600"}`}>
          <PieChartIcon className="w-5 h-5" />
        </div>
      </div>

      {allocation.slices.length > 0 ? (
        <div className="flex-1 flex flex-col items-center justify-between gap-5">
          <div className="relative w-40 h-40 flex items-center justify-center">
            <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
              {allocation.slices.map((s, idx) => (
                <circle
                  key={s.symbol}
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke={s.color}
                  strokeWidth={hoveredIdx === idx ? 14 : 11}
                  strokeLinecap="round"
                  strokeDasharray={s.strokeDasharray}
                  strokeDashoffset={s.strokeDashoffset}
                  className="transition-all duration-200 cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
              {hoveredSlice ? (
                <>
                  <span className="text-[10px] font-mono font-bold text-red-600 dark:text-red-400 truncate max-w-full">
                    {hoveredSlice.symbol}
                  </span>
                  <span className={`text-sm font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                    {hoveredSlice.pct.toFixed(1)}%
                  </span>
                </>
              ) : (
                <>
                  <span className={`text-[10px] uppercase font-bold ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    Papers
                  </span>
                  <span className={`text-lg font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                    {papers.length}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="w-full grid grid-cols-2 lg:grid-cols-3 gap-3">
            {allocation.slices.map((item, idx) => (
              <div
                key={item.symbol}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className={`flex flex-col p-2.5 rounded-xl border transition-colors ${
                  hoveredIdx === idx
                    ? darkMode
                      ? "bg-gray-700/70 border-gray-600"
                      : "bg-slate-50 border-slate-200"
                    : "border-transparent hover:bg-slate-50 dark:hover:bg-gray-700/40"
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                  <span
                    className={`text-[11px] font-mono font-semibold truncate ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}
                    title={item.name}
                  >
                    {item.symbol}
                  </span>
                </div>
                <div className="pl-4.5 flex items-baseline justify-between gap-2">
                  <span className={`text-sm font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                    {item.pct.toFixed(1)}%
                  </span>
                  <span className={`text-[10px] tabular-nums ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    ${item.notional.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
          <div className="relative w-32 h-32 flex items-center justify-center mb-4">
            <svg viewBox="0 0 100 100" className="w-full h-full">
              <circle
                cx="50"
                cy="50"
                r="38"
                fill="transparent"
                stroke={darkMode ? "#374151" : "#EAECEF"}
                strokeWidth="10"
                strokeDasharray="6 4"
              />
            </svg>
            <FileSpreadsheet className={`w-6 h-6 absolute ${darkMode ? "text-gray-500" : "text-slate-400"}`} />
          </div>
          <p className={`text-sm font-bold ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
            {isEn ? "No active Papers positions" : "Sin registro de Papers activos"}
          </p>
          <p className={`text-xs max-w-md mt-1 leading-relaxed ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
            {isEn
              ? "Paper contracts linked to your account automatically synchronize here valued at live FuelTrack prices."
              : "Los contratos Papers vinculados a tu cuenta se sincronizan aquí automáticamente valorados al precio vivo de FuelTrack."}
          </p>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. CommoditiesMarketsWidget (1-Col, 2-Row Span — Pure FuelTrack Filters)   */
/* -------------------------------------------------------------------------- */
export const CommoditiesMarketsWidget: React.FC<DashboardWidgetSharedProps> = ({
  markets,
  loadingMarkets,
  onSelectMarket,
  onNavigateSection,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { isFavorite, toggleFavorite, sortByFavorites } = useMarketFavorites();
  const [scopeTab, setScopeTab] = useState<"physical" | "all">("physical");
  const [catFilter, setCatFilter] = useState("All");

  const scopedItems = useMemo(
    () => (scopeTab === "physical" ? markets.filter((m) => m.is_physical_eligible) : markets),
    [markets, scopeTab]
  );

  const favCount = useMemo(
    () => scopedItems.filter((m) => isFavorite(m.symbol)).length,
    [scopedItems, isFavorite]
  );

  const categories = useMemo(() => {
    const cats = Array.from(new Set(scopedItems.map((m) => m.category).filter(Boolean))).sort();
    return ["All", "__FAVORITES__", ...cats.slice(0, 6)];
  }, [scopedItems]);

  const filtered = useMemo(() => {
    const base =
      catFilter === "__FAVORITES__"
        ? scopedItems.filter((m) => isFavorite(m.symbol))
        : catFilter === "All"
        ? scopedItems
        : scopedItems.filter((m) => m.category === catFilter);
    return sortByFavorites(base).slice(0, 14);
  }, [scopedItems, catFilter, isFavorite, sortByFavorites]);

  return (
    <div
      className={`p-5 lg:p-6 rounded-2xl h-full flex flex-col transition-all hover:-translate-y-0.5 ${
        darkMode
          ? "bg-gray-800/90 backdrop-blur-md border border-gray-700"
          : "bg-white shadow-[0_6px_24px_rgba(13,29,58,0.05)] border border-[#EAECEF]"
      }`}
    >
      <div
        className="flex justify-between items-center mb-4 cursor-pointer group shrink-0"
        onClick={() => onNavigateSection("Market Price")}
      >
        <div className="flex items-center gap-2 min-w-0">
          <h3 className={`text-sm font-bold tracking-wider uppercase truncate group-hover:text-red-600 transition-colors ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
            {isEn ? "Commodities Markets" : "Mercados de Commodities"}
          </h3>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0 ${darkMode ? "bg-gray-700 text-gray-300" : "bg-slate-100 text-[#646E82]"}`}>
            {isEn ? "Go to Markets" : "Ir a Markets"} &rarr;
          </span>
        </div>
        <div className={`p-2 rounded-lg shrink-0 ${darkMode ? "bg-gray-700 text-red-400" : "bg-red-50 text-red-600"}`}>
          <Activity className="w-4 h-4" />
        </div>
      </div>

      {/* Scope Bar + Category Pills */}
      <div className="shrink-0 mb-4 space-y-2.5">
        <div className={`flex items-center gap-2 border-b pb-1.5 ${darkMode ? "border-gray-700" : "border-gray-100"}`}>
          {(
            [
              { key: "physical" as const, label: isEn ? "PHYSICAL OIL & GAS" : "FÍSICOS OIL & GAS" },
              { key: "all" as const, label: isEn ? "ALL" : "TODOS" },
            ]
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setScopeTab(tab.key);
                setCatFilter("All");
              }}
              className={`text-[11px] font-bold px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                scopeTab === tab.key
                  ? darkMode
                    ? "bg-gray-700 text-white"
                    : "bg-[#0D1D3A] text-white"
                  : darkMode
                  ? "text-gray-400 hover:text-gray-200"
                  : "text-[#646E82] hover:text-[#0D1D3A]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {categories.map((c) => {
            const isFavTab = c === "__FAVORITES__";
            const label = isFavTab
              ? `${isEn ? "Favorites" : "Favoritos"} (${favCount})`
              : c === "All"
              ? isEn
                ? "All"
                : "Todos"
              : c;
            return (
              <button
                key={c}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCatFilter(c);
                }}
                className={`text-[10px] px-2.5 py-1 font-semibold rounded-full transition-colors cursor-pointer inline-flex items-center gap-1 ${
                  catFilter === c
                    ? isFavTab
                      ? "bg-amber-500 text-slate-950 shadow-xs"
                      : "bg-red-600 text-white shadow-xs"
                    : isFavTab
                    ? darkMode
                      ? "bg-amber-500/10 border border-amber-500/35 text-amber-300 hover:bg-amber-500/20"
                      : "bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100"
                    : darkMode
                    ? "bg-gray-700 text-gray-300 hover:bg-gray-600"
                    : "bg-slate-100 text-[#646E82] hover:bg-slate-200"
                }`}
              >
                {isFavTab && <Star className="w-3 h-3 fill-current shrink-0" />}
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 flex flex-col gap-2 overflow-y-auto pagination-thin-scroll pr-1 min-h-0 max-h-[520px]">
        {loadingMarkets ? (
          [0, 1, 2, 3, 4].map((i) => <div key={i} className="h-14 rounded-xl hso-skeleton shrink-0" />)
        ) : filtered.length > 0 ? (
          filtered.map((item) => {
            const chg = item.change_pct;
            const hasChg = chg !== null && chg !== undefined;
            const isPos = (chg ?? 0) >= 0;
            const fav = isFavorite(item.symbol);
            return (
              <div
                key={item.symbol}
                onClick={() => onSelectMarket(item)}
                className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                  fav
                    ? darkMode
                      ? "border-amber-500/40 bg-amber-500/5 hover:border-amber-400/70"
                      : "border-amber-300/80 bg-amber-50/35 hover:border-amber-400"
                    : darkMode
                    ? "border-gray-700/70 bg-gray-900/35 hover:bg-gray-700/50"
                    : "border-[#EAECEF]/80 bg-slate-50/60 hover:bg-white hover:border-red-200"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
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
                    className="p-1.5 -m-1 rounded-lg shrink-0 hover:bg-amber-500/15 hover:scale-110 transition-all cursor-pointer"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        fav ? "fill-amber-400 text-amber-500" : darkMode ? "text-gray-500 hover:text-amber-400" : "text-slate-300 hover:text-amber-500"
                      }`}
                    />
                  </button>
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-[11px] text-red-600 dark:text-red-400 truncate">
                      {item.symbol}
                    </div>
                    <div className={`text-xs font-semibold truncate ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
                      {item.name}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <PriceSparkline points={item.sparkline} width={56} height={22} />
                  <div className="text-right tabular-nums">
                    <div className={`text-xs font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                      {formatMarketPrice(item.price, item.unit)}
                    </div>
                    <div
                      className={`text-[10px] font-bold ${
                        !hasChg ? "text-slate-400" : isPos ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {formatChangePct(chg)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs text-[#646E82] dark:text-gray-400 py-8">
            {isEn ? "No data available." : "Sin datos disponibles."}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. BankingWidget (1-Col Span — Signature Crimson Card, Honest $0.00 BaaS)  */
/* -------------------------------------------------------------------------- */
export const BankingWidget: React.FC<DashboardWidgetSharedProps> = () => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";

  const notifyBaasPending = (action: string) => {
    toast(
      isEn
        ? `${action}: BaaS Banking module scheduled for the upcoming phase.`
        : `${action}: Módulo BaaS Banking pendiente de enlace en la siguiente etapa.`,
      { icon: "🏦" }
    );
  };

  return (
    <div
      className={`p-5 lg:p-6 rounded-2xl h-full flex flex-col justify-between transition-all hover:-translate-y-0.5 ${
        darkMode
          ? "bg-gray-800/90 backdrop-blur-md border border-gray-700"
          : "bg-white shadow-[0_6px_24px_rgba(13,29,58,0.05)] border border-[#EAECEF]"
      }`}
    >
      <div className="flex justify-between items-center mb-4">
        <div className="flex items-center gap-2">
          <h3 className={`text-sm font-bold tracking-wider uppercase ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
            {isEn ? "Banking" : "Banca"}
          </h3>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${darkMode ? "bg-gray-700 text-gray-300" : "bg-slate-100 text-[#646E82]"}`}>
            BaaS &bull; {isEn ? "Coming Soon" : "Próximamente"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => notifyBaasPending("BaaS")}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            darkMode ? "hover:bg-white/10 text-gray-400" : "hover:bg-slate-100 text-slate-500"
          }`}
          aria-label={isEn ? "Banking options" : "Opciones bancarias"}
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Signature Crimson Balance Card */}
      <div className="relative overflow-hidden rounded-xl p-5 mb-5 bg-gradient-to-br from-[#E31837] to-[#8a0b1e] text-white shadow-lg shadow-red-900/20">
        <div className="absolute -top-10 -right-10 w-32 h-32 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-white/10 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex justify-between items-start mb-4">
          <div className="text-xs font-semibold opacity-85 tracking-wider">
            {isEn ? "TOTAL BALANCE" : "BALANCE TOTAL"}
          </div>
          <CreditCard className="w-5 h-5 opacity-85" />
        </div>

        <div className="relative z-10 text-3xl font-bold tracking-tight tabular-nums mb-1">$0.00</div>
        <div className="relative z-10 text-xs font-medium opacity-85">
          {isEn ? "BaaS account pending connection" : "Cuenta BaaS pendiente de vinculación"}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 mt-auto">
        <button
          type="button"
          onClick={() => notifyBaasPending(isEn ? "Deposit" : "Depósito")}
          className="flex items-center justify-center gap-2 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-transform active:scale-95 bg-[#0D1D3A] hover:bg-[#172e58] text-white cursor-pointer"
        >
          <ArrowDownLeft className="w-4 h-4" />
          <span>{isEn ? "Deposit" : "Depositar"}</span>
        </button>
        <button
          type="button"
          onClick={() => notifyBaasPending(isEn ? "Send" : "Enviar")}
          className={`flex items-center justify-center gap-2 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-transform active:scale-95 cursor-pointer ${
            darkMode ? "bg-white/10 hover:bg-white/20 text-white" : "bg-red-50 hover:bg-red-100 text-red-700"
          }`}
        >
          <ArrowUpRight className="w-4 h-4" />
          <span>{isEn ? "Send" : "Enviar"}</span>
        </button>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. ComplianceStatusWidget (Driven by real user?.kyc_status)               */
/* -------------------------------------------------------------------------- */
export const ComplianceStatusWidget: React.FC<DashboardWidgetSharedProps> = ({
  onNavigateSection,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { user } = useAuth();
  const status = (user?.kyc_status || "UNVERIFIED").toUpperCase();

  const kycMeta = useMemo(() => {
    if (status === "APPROVED") {
      return {
        progress: 100,
        color: "#10B981",
        label: isEn ? "Verified" : "Verificado",
        subtitle: isEn ? "KYC and AML checks completed." : "Controles KYC y AML completados.",
      };
    }
    if (status === "PENDING" || status === "IN_REVIEW" || status === "PENDING_REVIEW") {
      return {
        progress: 50,
        color: "#F59E0B",
        label: isEn ? "In Review" : "En Revisión",
        subtitle: isEn ? "Corporate KYC dossier under review." : "Documentación KYC corporativa en revisión.",
      };
    }
    return {
      progress: 25,
      color: "#F59E0B",
      label: isEn ? "Pending KYC" : "KYC Pendiente",
      subtitle: isEn ? "Complete KYC verification to operate." : "Completa tu verificación KYC para operar.",
    };
  }, [status, isEn]);

  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (kycMeta.progress / 100) * circumference;

  return (
    <div
      className={`p-5 lg:p-6 rounded-2xl h-full flex flex-col justify-between transition-all hover:-translate-y-0.5 ${
        darkMode
          ? "bg-gray-800/90 backdrop-blur-md border border-gray-700"
          : "bg-white shadow-[0_6px_24px_rgba(13,29,58,0.05)] border border-[#EAECEF]"
      }`}
    >
      <div
        className="flex justify-between items-center mb-3 cursor-pointer group"
        onClick={() => onNavigateSection("Due Diligence")}
      >
        <div className="flex items-center gap-2 min-w-0">
          <h3 className={`text-sm font-bold tracking-wider uppercase truncate group-hover:text-red-600 transition-colors ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
            {isEn ? "Compliance Status" : "Estado de Cumplimiento"}
          </h3>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0 ${darkMode ? "bg-gray-700 text-gray-300" : "bg-slate-100 text-[#646E82]"}`}>
            Due Diligence &rarr;
          </span>
        </div>
        <div className={`p-2 rounded-lg shrink-0 ${darkMode ? "bg-gray-700 text-red-400" : "bg-red-50 text-red-600"}`}>
          <Shield className="w-4 h-4" />
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center py-3">
        <div className="relative w-32 h-32 flex items-center justify-center">
          <svg className="w-full h-full transform -rotate-90 absolute">
            <circle
              cx="64"
              cy="64"
              r={radius}
              stroke={darkMode ? "#374151" : "#f1f5f9"}
              strokeWidth="10"
              fill="transparent"
            />
            <circle
              cx="64"
              cy="64"
              r={radius}
              stroke={kycMeta.color}
              strokeWidth="10"
              fill="transparent"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-all duration-700 ease-out"
              strokeLinecap="round"
            />
          </svg>
          <span className={`text-2xl font-bold tabular-nums z-10 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
            {kycMeta.progress}%
          </span>
        </div>

        <div className="mt-3 text-center">
          <div className={`font-bold text-base flex items-center justify-center gap-1.5 ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
            <CheckCircle className="w-4 h-4" style={{ color: kycMeta.color }} />
            <span>{kycMeta.label}</span>
          </div>
          <p className={`text-xs mt-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
            {kycMeta.subtitle}
          </p>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. ActiveOperationsWidget (1-Col, 2-Row Span — Real Papers + P2P Actives)  */
/* -------------------------------------------------------------------------- */
export const ActiveOperationsWidget: React.FC<DashboardWidgetSharedProps> = ({
  markets,
  onSelectMarket,
  onNavigateSection,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { papers } = usePapersRegistry();
  const [activeTab, setActiveTab] = useState<"papers" | "p2p">("papers");

  return (
    <div
      className={`p-5 lg:p-6 rounded-2xl h-full flex flex-col transition-all hover:-translate-y-0.5 ${
        darkMode
          ? "bg-gray-800/90 backdrop-blur-md border border-gray-700"
          : "bg-white shadow-[0_6px_24px_rgba(13,29,58,0.05)] border border-[#EAECEF]"
      }`}
    >
      <div
        className="flex justify-between items-center mb-4 cursor-pointer group shrink-0"
        onClick={() => onNavigateSection("Portfolio")}
      >
        <div className="flex items-center gap-2 min-w-0">
          <h3 className={`text-sm font-bold tracking-wider uppercase truncate group-hover:text-red-600 transition-colors ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
            {isEn ? "Active Papers & P2P" : "Papers y P2P Activos"}
          </h3>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0 ${darkMode ? "bg-gray-700 text-gray-300" : "bg-slate-100 text-[#646E82]"}`}>
            {isEn ? "Go to Portfolio" : "Ir al Portafolio"} &rarr;
          </span>
        </div>
        <div className={`p-2 rounded-lg shrink-0 ${darkMode ? "bg-gray-700 text-red-400" : "bg-red-50 text-red-600"}`}>
          <Activity className="w-4 h-4" />
        </div>
      </div>

      {/* Pill Tabs */}
      <div className="shrink-0 mb-4 flex items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {(
            [
              { id: "papers" as const, label: isEn ? `Active Papers (${papers.length})` : `Papers Activos (${papers.length})` },
              { id: "p2p" as const, label: isEn ? "Active P2P (0)" : "P2P Activos (0)" },
            ]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative text-[10px] px-3 py-1 font-bold rounded-full transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? "text-white"
                  : darkMode
                  ? "bg-gray-700 text-gray-300 hover:bg-gray-600"
                  : "bg-slate-100 text-[#646E82] hover:bg-slate-200"
              }`}
            >
              {activeTab === tab.id && (
                <motion.span
                  layoutId="dashboard-active-ops-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-red-600"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          ))}
        </div>

      </div>

      <div className="flex-1 flex flex-col gap-2.5 overflow-y-auto pagination-thin-scroll pr-1 min-h-0 max-h-[520px]">
        {activeTab === "papers" ? (
          papers.length > 0 ? (
            papers.map((p) => {
              const mkt = markets.find((m) => m.symbol.toUpperCase() === p.symbol.toUpperCase());
              const current = mkt?.price ?? p.entry_price;
              const dir = p.side === "LONG" ? 1 : -1;
              const pnl = dir * (current - p.entry_price) * p.quantity;
              const isPnlPos = pnl >= 0;

              return (
                <div
                  key={p.id}
                  onClick={() => mkt && onSelectMarket(mkt)}
                  className={`flex items-center justify-between gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer ${
                    darkMode
                      ? "border-gray-700/80 bg-gray-900/40 hover:bg-gray-700/50"
                      : "border-[#EAECEF] bg-slate-50/70 hover:bg-white hover:border-red-200"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center font-bold text-[10px] ${
                        p.side === "LONG"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                          : "bg-red-500/15 text-red-600 dark:text-red-300"
                      }`}
                    >
                      {p.side === "LONG" ? "L" : "S"}
                    </div>
                    <div className="min-w-0">
                      <div className={`font-mono font-bold text-xs truncate ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                        {p.symbol}
                      </div>
                      <div className={`text-[10px] tabular-nums ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                        Qty {p.quantity} &bull; Entry {formatMarketPrice(p.entry_price, p.unit)}
                      </div>
                    </div>
                  </div>

                    <div className="text-right tabular-nums shrink-0">
                      <div className={`text-xs font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                        {formatMarketPrice(current, p.unit)}
                      </div>
                      <div className={`text-[10px] font-bold ${isPnlPos ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
                        {isPnlPos ? "+" : ""}${pnl.toFixed(2)}
                      </div>
                    </div>
                </div>
              );
            })
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <Clock className="w-6 h-6 mb-2 text-slate-400 opacity-60" />
              <p className={`text-xs font-semibold ${darkMode ? "text-gray-300" : "text-[#0D1D3A]"}`}>
                {isEn ? "No active papers currently." : "Sin operaciones Papers activas."}
              </p>
            </div>
          )
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
            <Clock className="w-6 h-6 mb-2 text-slate-400 opacity-60" />
            <p className={`text-xs font-semibold ${darkMode ? "text-gray-300" : "text-[#0D1D3A]"}`}>
              {isEn ? "No active P2P orders currently." : "Sin órdenes P2P activas."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
