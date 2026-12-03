import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Calculator,
  CheckCircle2,
  ChevronRight,
  FileCheck2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
} from "lucide-react";
import DashboardLayout, { DashboardSectionKey } from "../layouts/DashboardLayout";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useMarketFavorites } from "../hooks/useMarketFavorites";
import InteractivePriceChart from "../components/markets/InteractivePriceChart";
import HsoLoadingOverlay from "../components/ui/HsoLoadingOverlay";
import PriceSparkline from "../components/markets/PriceSparkline";
import FuelTrackQuoteModal from "../components/markets/FuelTrackQuoteModal";
import KycExpressModal from "../components/kyc/KycExpressModal";
import NewsPanel from "../components/markets/NewsPanel";
import MarketsExplorerPanel from "../components/markets/MarketsExplorerPanel";
import DashboardsPanel from "../components/dashboards/DashboardsPanel";
import PortfolioPanel from "../components/portfolio/PortfolioPanel";
import SupportCrmPanel from "../components/support/SupportCrmPanel";
import {
  ChartTimeframe,
  KycStatusResponse,
  LiveCandleTick,
  MarketItem,
  MarketOverviewResponse,
  MarketScope,
  OhlcvResponse,
  fetchKycStatus,
  fetchMarketOhlcv,
  fetchMarketsOverview,
  formatChangePct,
  formatMarketPrice,
  openMarketStream,
} from "../services/marketApi";

const CARD_SPARK_COLORS = ["#8B5CF6", "#EF4444", "#F59E0B", "#3B82F6"];
const CARD_BADGE_CLASSES = [
  "bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300",
  "bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300",
  "bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300",
  "bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300",
];
const HOME_TIMEFRAMES: ChartTimeframe[] = ["1W", "1M", "3M", "6M", "1Y", "ALL"];

const DashboardHomePage: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const { darkMode } = useTheme();
  const { isFavorite, toggleFavorite } = useMarketFavorites();

  const [activeSection, setActiveSection] = useState<DashboardSectionKey>("Home");
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("1M");
  const [scope, setScope] = useState<MarketScope>("physical");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [streamSearch, setStreamSearch] = useState("");
  const [showKYCModal, setShowKYCModal] = useState(false);

  const [overview, setOverview] = useState<MarketOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [allCatalog, setAllCatalog] = useState<MarketItem[]>([]);
  const [allCatalogLoading, setAllCatalogLoading] = useState(true);

  const [selectedMarket, setSelectedMarket] = useState<MarketItem | null>(null);
  const [ohlcv, setOhlcv] = useState<OhlcvResponse | null>(null);
  const [ohlcvLoading, setOhlcvLoading] = useState(true);
  const [liveTick, setLiveTick] = useState<LiveCandleTick | null>(null);
  const [quoteAsset, setQuoteAsset] = useState<MarketItem | null>(null);
  const [kycRecord, setKycRecord] = useState<KycStatusResponse | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [silentTick, setSilentTick] = useState(0);

  const filterStateRef = useRef({ scope, selectedCategory, streamSearch });
  filterStateRef.current = { scope, selectedCategory, streamSearch };
  const selectedPriceRef = useRef<number | null>(null);
  selectedPriceRef.current = selectedMarket?.price ?? null;
  const lastDriftSyncRef = useRef<number>(0);

  useEffect(() => {
    refreshProfile().catch(() => undefined);
  }, [refreshProfile]);

  // Fetch filtered overview for Home Markets panel
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setOverviewLoading(true);
      try {
        const res = await fetchMarketsOverview({
          scope,
          category: selectedCategory,
          search: streamSearch,
          limit: 300,
        });
        if (!active) return;
        setOverview(res);
        setSelectedMarket((prev) => {
          if (prev) {
            const inItems = res.items.find((x) => x.symbol === prev.symbol);
            if (inItems) return inItems;
            const inBench =
              scope === "all" || prev.is_physical_eligible
                ? res.benchmarks.find((x) => x.symbol === prev.symbol)
                : undefined;
            if (inBench && selectedCategory === "All" && !streamSearch.trim()) {
              return inBench;
            }
          }
          return res.items[0] || res.benchmarks[0] || null;
        });
      } catch {
        if (active) setOverview(null);
      } finally {
        if (active) setOverviewLoading(false);
      }
    }, 140);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [scope, selectedCategory, streamSearch, refreshTick]);

  // Shared cached full catalog for Summary & Portfolio widgets (hits backend RAM cache)
  useEffect(() => {
    let active = true;
    setAllCatalogLoading(true);
    fetchMarketsOverview({ scope: "all", limit: 300 })
      .then((res) => {
        if (active) setAllCatalog(res.items || []);
      })
      .catch(() => {
        if (active) setAllCatalog([]);
      })
      .finally(() => {
        if (active) setAllCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  // Silent periodic sync (45s when tab visible) keeping live prices & daily deltas aligned without skeleton flicker
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setSilentTick((t) => t + 1);
      }
    }, 45_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (silentTick === 0) return;
    let active = true;
    const { scope: curScope, selectedCategory: curCat, streamSearch: curSearch } = filterStateRef.current;

    fetchMarketsOverview({
      scope: curScope,
      category: curCat,
      search: curSearch,
      limit: 300,
    })
      .then((res) => {
        if (!active) return;
        setOverview(res);
        setSelectedMarket((prev) => {
          if (!prev) return res.items[0] || res.benchmarks[0] || null;
          return (
            res.items.find((x) => x.symbol === prev.symbol) ||
            res.benchmarks.find((x) => x.symbol === prev.symbol) ||
            prev
          );
        });
      })
      .catch(() => undefined);

    fetchMarketsOverview({ scope: "all", limit: 300 })
      .then((res) => {
        if (active) setAllCatalog(res.items || []);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [silentTick]);

  // Strict reset & abort controller on every market or timeframe switch
  const activeSymbol = selectedMarket?.symbol || "";
  useEffect(() => {
    if (!activeSymbol) {
      setOhlcv(null);
      setOhlcvLoading(false);
      return;
    }
    const controller = new AbortController();
    setOhlcv(null);
    setOhlcvLoading(true);

    fetchMarketOhlcv(activeSymbol, timeframe, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setOhlcv(res);
        const curPrice = selectedPriceRef.current;
        if (
          res.latest_price !== null &&
          curPrice !== null &&
          Math.abs(res.latest_price - curPrice) > 0.005 &&
          Date.now() - lastDriftSyncRef.current > 5_000
        ) {
          lastDriftSyncRef.current = Date.now();
          setSilentTick((t) => t + 1);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && err?.name !== "CanceledError") {
          setOhlcv(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setOhlcvLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [activeSymbol, timeframe, refreshTick]);

  // Real-time FuelTrack SSE snapshot/candle updates backed by shared SWR cache
  useEffect(() => {
    if (!activeSymbol) {
      setLiveTick(null);
      return;
    }
    setLiveTick(null);
    const close = openMarketStream(activeSymbol, (tick) => setLiveTick(tick));
    return close;
  }, [activeSymbol, timeframe]);

  // Load KYC audit receipt when viewing Due Diligence or opening modal
  useEffect(() => {
    if (activeSection !== "Due Diligence" && !showKYCModal) return;
    let active = true;
    fetchKycStatus()
      .then((res) => {
        if (active) setKycRecord(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [activeSection, showKYCModal]);

  const sortedOverviewItems = useMemo(() => {
    const items = overview?.items || [];
    return [...items].sort((a, b) => {
      const favA = isFavorite(a.symbol) ? 0 : 1;
      const favB = isFavorite(b.symbol) ? 0 : 1;
      return favA - favB;
    });
  }, [overview?.items, isFavorite]);

  const periodStats = useMemo(() => {
    const pts = ohlcv?.points || [];
    if (!pts.length) return null;
    const periodHigh = Math.max(...pts.map((p) => p.high));
    const periodLow = Math.min(...pts.map((p) => p.low));
    const periodReturn = ohlcv?.change_pct ?? null;
    return { periodHigh, periodLow, periodReturn };
  }, [ohlcv]);

  const isKycApproved = user?.kyc_status === "APPROVED";
  const displayPrice = liveTick?.last_candle?.close ?? selectedMarket?.price ?? ohlcv?.latest_price ?? null;
  const dailyDelta = selectedMarket?.change_pct ?? null;
  const isDailyPositive = (dailyDelta ?? 0) >= 0;
  const isChartPositive = (ohlcv?.change_pct ?? dailyDelta ?? 0) >= 0;
  const sourceStatus = overview?.source_status || "SOURCE_UNAVAILABLE";
  const categories = ["All", ...(overview?.categories || [])];

  const handleSelectMarket = (item: MarketItem) => {
    setSelectedMarket(item);
    if (activeSection !== "Home") {
      setActiveSection("Home");
    }
  };

  return (
    <DashboardLayout activeSection={activeSection} onSelectSection={setActiveSection}>
      <div className="w-full flex flex-col gap-4 pb-6">
        {/* Identity Verification (KYC) Banner matching Image 2 */}
        {!isKycApproved && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className={`p-3.5 sm:px-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-2xs ${
              darkMode
                ? "bg-amber-500/10 border-amber-500/25 text-amber-300"
                : "bg-amber-50/95 border-amber-200 text-amber-700"
            }`}
          >
            <div className="flex items-center gap-2.5 font-medium">
              <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                <strong>Identity Verification (KYC):</strong> Your account is not verified yet. Complete identity verification inside the dashboard when ready for physical Oil &amp; Gas operations.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowKYCModal(true)}
              className={`inline-flex items-center gap-1 font-bold px-3.5 py-1.5 rounded-xl transition-all shrink-0 cursor-pointer ${
                darkMode
                  ? "bg-amber-500/20 hover:bg-amber-500/30 text-amber-200"
                  : "bg-amber-200/70 hover:bg-amber-300/80 text-amber-900"
              }`}
            >
              <span>Complete KYC</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}

        <AnimatePresence mode="wait">
          {activeSection === "Dashboards" && (
            <motion.div
              key="section-dashboards"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="flex flex-col gap-6"
            >
              <DashboardsPanel
                markets={allCatalog}
                loadingMarkets={allCatalogLoading}
                onSelectMarket={handleSelectMarket}
                onNavigateSection={setActiveSection}
              />
            </motion.div>
          )}

          {activeSection === "Portfolio" && (
            <motion.div
              key="section-portfolio"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              <PortfolioPanel
                markets={allCatalog}
                loadingMarkets={allCatalogLoading}
                onSelectMarket={handleSelectMarket}
                onNavigateMarkets={() => setActiveSection("Market Price")}
              />
            </motion.div>
          )}

          {activeSection === "News" && (
            <motion.div
              key="section-news"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              <NewsPanel />
            </motion.div>
          )}

          {activeSection === "Market Price" && (
            <motion.div
              key="section-market-price"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              <MarketsExplorerPanel
                initialScope="all"
                askMarketMode
                title="Market Price — Mercado Digital (Papers) & Físico"
                subtitle="Elige entre Mercado Digital (+200 commodities unificados) o Mercado Físico Oil & Gas (92 activos) y cotiza con FuelTrack"
                onSelectForChart={handleSelectMarket}
                onOpenInTrading={(item) => {
                  setSelectedMarket(item);
                  setActiveSection("Trading");
                }}
              />
            </motion.div>
          )}

          {activeSection === "Trading" && (
            <motion.div
              key="section-trading"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className={`p-6 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col gap-4 ${
                darkMode ? "bg-gray-800 border-gray-700 text-gray-100" : "bg-white border-[#EAECEF] text-[#0D1D3A]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-red-600 dark:text-red-400">
                    Módulo en Preparación · Próximamente
                  </span>
                  <h2 className="text-xl font-bold mt-0.5">
                    Terminal de Trading {selectedMarket ? `— ${selectedMarket.symbol}` : ""}
                  </h2>
                  <p className={`text-xs mt-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    La ejecución de órdenes Papers y libro operativo se habilitará próximamente en esta vista.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSection("Market Price")}
                  className="px-4 py-2 rounded-xl bg-[#0D1D3A] hover:bg-[#152c54] dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                >
                  Volver a Market Price
                </button>
              </div>
              {selectedMarket && (
                <div className={`p-4 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${darkMode ? "bg-gray-900/50 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                  <div>
                    <strong className="text-sm">{selectedMarket.name}</strong>
                    <div className={darkMode ? "text-gray-400" : "text-[#646E82]"}>
                      {selectedMarket.symbol} &bull; {selectedMarket.category}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-extrabold tabular-nums">
                      {formatMarketPrice(selectedMarket.price, selectedMarket.unit)}
                    </div>
                    <div className={`text-[11px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                      {selectedMarket.unit}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {activeSection === "Due Diligence" && (
            <motion.div
              key="section-due-diligence"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className={`p-6 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col gap-5 ${
                darkMode ? "bg-gray-800 border-gray-700 text-gray-100" : "bg-white border-[#EAECEF] text-[#0D1D3A]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold">Due Diligence &amp; Identity Verification (KYC)</h2>
                  <p className={`text-xs mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    Trámite Express cifrado con verificación SHA-256 para habilitar órdenes físicas Oil &amp; Gas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowKYCModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0D1321] text-xs font-extrabold cursor-pointer transition-colors"
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>{kycRecord?.has_submission ? "Actualizar Documentos KYC" : "Completar KYC Express"}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className={`p-4 rounded-xl border ${darkMode ? "bg-gray-900/50 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                  <div className="opacity-70 uppercase font-semibold text-[10px]">Estado Actual</div>
                  <div className="text-base font-bold mt-1 text-amber-500">
                    {kycRecord?.kyc_status || user?.kyc_status || "UNVERIFIED"}
                  </div>
                </div>
                <div className={`p-4 rounded-xl border ${darkMode ? "bg-gray-900/50 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                  <div className="opacity-70 uppercase font-semibold text-[10px]">Documento Enviado</div>
                  <div className="text-sm font-bold mt-1">
                    {kycRecord?.has_submission
                      ? `${String(kycRecord.document_type || "").toUpperCase()} (${kycRecord.front_filename || "Anverso"})`
                      : "Sin archivos enviados"}
                  </div>
                </div>
                <div className={`p-4 rounded-xl border ${darkMode ? "bg-gray-900/50 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                  <div className="opacity-70 uppercase font-semibold text-[10px]">Integridad Criptográfica</div>
                  <div className="text-xs font-mono mt-1.5 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>
                      {kycRecord?.front_sha256 ? `SHA-256: ${kycRecord.front_sha256.slice(0, 14)}…` : "Pendiente de carga"}
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {activeSection === "Support" && (
            <motion.div
              key="section-support"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              <SupportCrmPanel />
            </motion.div>
          )}

          {activeSection !== "Home" &&
            activeSection !== "Dashboards" &&
            activeSection !== "Portfolio" &&
            activeSection !== "News" &&
            activeSection !== "Market Price" &&
            activeSection !== "Trading" &&
            activeSection !== "Due Diligence" &&
            activeSection !== "Support" && (
              <motion.div
                key={`section-${activeSection}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className={`p-6 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] ${
                  darkMode ? "bg-gray-800 border-gray-700 text-gray-100" : "bg-white border-[#EAECEF] text-[#0D1D3A]"
                }`}
              >
                <h2 className="text-lg font-bold mb-1">{activeSection}</h2>
                <p className={`text-sm ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                  Módulo preparado dentro de la arquitectura HSO Trading. Selecciona Home, Dashboards, Portfolio, News, Market Price o Due Diligence.
                </p>
              </motion.div>
            )}

          {activeSection === "Home" && (
            <motion.div
              key="section-home"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="flex flex-col gap-4 w-full"
            >
              {/* TOP BRANDED LOADING OR 4x25% SPARKLINE BENCHMARK CARDS */}
              {overviewLoading && !overview?.benchmarks.length && (
                <HsoLoadingOverlay
                  variant="panel"
                  title="Sincronizando Benchmarks & Terminal FuelTrack"
                  subtitle="Cargando precios en vivo, históricos de velas y sparklines 1M..."
                  steps={["Feed FuelTrack LIVE", "Históricos 1M", "Sello SHA-256"]}
                  activeStep={1}
                />
              )}
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {overviewLoading && !overview?.benchmarks.length
                  ? [0, 1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className={`h-[136px] rounded-2xl border p-4 ${
                          darkMode ? "bg-gray-800/80 border-gray-700" : "bg-white border-[#EAECEF] shadow-[0_4px_20px_rgba(0,0,0,0.03)]"
                        }`}
                      >
                        <div className="h-full w-full rounded-xl hso-skeleton" />
                      </div>
                    ))
                  : (overview?.benchmarks || []).slice(0, 4).map((bm, idx) => {
                      const active = selectedMarket?.symbol === bm.symbol;
                      const chg = bm.change_pct;
                      const hasChg = chg !== null && chg !== undefined;
                      const pos = (chg ?? 0) >= 0;
                      const fav = isFavorite(bm.symbol);
                      const sparkColor = CARD_SPARK_COLORS[idx % CARD_SPARK_COLORS.length];
                      const badgeClass = CARD_BADGE_CLASSES[idx % CARD_BADGE_CLASSES.length];
                      const pnlDollar =
                        hasChg && chg !== 0 && bm.price > 0
                          ? bm.price - bm.price / (1 + chg / 100)
                          : null;
                      return (
                        <motion.div
                          key={bm.symbol}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedMarket(bm)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedMarket(bm);
                            }
                          }}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22, delay: idx * 0.04 }}
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.99 }}
                          className={`text-left h-[136px] rounded-2xl border p-4 flex flex-col justify-between transition-colors cursor-pointer ${
                            active
                              ? darkMode
                                ? "bg-gray-800 border-amber-400/70 ring-1 ring-amber-400/30"
                                : "bg-white border-amber-300 shadow-[0_6px_22px_rgba(245,158,11,0.10)]"
                              : darkMode
                              ? "bg-gray-800/85 border-gray-700 hover:border-gray-600"
                              : "bg-white border-[#EAECEF] hover:border-slate-300 shadow-[0_4px_20px_rgba(0,0,0,0.03)]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 w-full">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-[10px] font-extrabold shrink-0 ${badgeClass}`}>
                                {bm.symbol.split("-")[1] || "FT"}
                              </div>
                              <div className="min-w-0">
                                <div className={`text-xs font-bold line-clamp-1 ${darkMode ? "text-gray-100" : "text-[#0D1D3A]"}`}>
                                  {bm.name}
                                </div>
                                <div className={`text-[10px] font-medium truncate ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                                  {bm.category} &bull; {bm.symbol}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => toggleFavorite(bm.symbol, e)}
                              title={fav ? "Quitar de favoritos" : "Agregar a favoritos"}
                              className="shrink-0 hover:scale-110 transition-transform cursor-pointer"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  fav
                                    ? "fill-amber-400 text-amber-500"
                                    : darkMode
                                    ? "text-gray-600 hover:text-amber-400"
                                    : "text-slate-300 hover:text-amber-400"
                                }`}
                              />
                            </button>
                          </div>

                          <div className="flex items-end justify-between gap-2 w-full">
                            <div className="min-w-0">
                              <div className={`text-xl font-extrabold tabular-nums tracking-tight ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                                {formatMarketPrice(bm.price, bm.unit)}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5 text-[10px] tabular-nums">
                                <span className={darkMode ? "text-gray-400" : "text-[#646E82]"}>PNL Daily</span>
                                <span className={`font-bold ${pnlDollar === null ? "text-slate-400" : pos ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}`}>
                                  {pnlDollar === null ? "-" : `${pnlDollar >= 0 ? "+" : "-"}$${Math.abs(pnlDollar).toFixed(2)}`}
                                </span>
                                <span
                                  className={`font-bold px-1.5 py-0.2 rounded-full ${
                                    !hasChg
                                      ? "bg-slate-100 text-slate-500 dark:bg-gray-700 dark:text-gray-300"
                                      : pos
                                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                      : "bg-red-500/15 text-red-600 dark:text-red-400"
                                  }`}
                                >
                                  {formatChangePct(chg)}
                                </span>
                              </div>
                            </div>

                            <PriceSparkline
                              points={bm.sparkline}
                              width={84}
                              height={32}
                              strokeColor={sparkColor}
                              showArea
                            />
                          </div>
                        </motion.div>
                      );
                    })}
              </div>

              {/* MAIN ROW: Single Unified TradingView Terminal (Left 68%) + Markets Panel (Right 32%) */}
              <div className="w-full flex flex-col xl:flex-row gap-4 items-stretch">
                {/* Left (68%): Unified Live Chart Canvas */}
                <div
                  className={`w-full xl:w-[68%] p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col justify-between gap-3.5 transition-colors duration-200 ${
                    darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
                  }`}
                >
                  {/* Header: Symbol, Live Price, Sesión Delta, Timeframes, Source & Cotizar */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-red-600/10 text-red-600 dark:text-red-400">
                          {selectedMarket?.symbol || "FT-*"}
                        </span>
                        <h2 className={`text-base sm:text-lg font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                          {selectedMarket ? selectedMarket.name : "Market Assets Overview"}
                        </h2>
                        {selectedMarket && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              selectedMarket.is_physical_eligible
                                ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300"
                                : darkMode
                                ? "bg-gray-700 text-gray-300"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {selectedMarket.is_physical_eligible ? "Físico Elegible" : "Digital / Paper"}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
                        <span className={`text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                          {formatMarketPrice(displayPrice, selectedMarket?.unit)}
                        </span>
                        <span className={`text-xs font-medium ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                          {selectedMarket?.unit || "USD/bbl"}
                        </span>
                        <span
                          title="Variación diaria de sesión FuelTrack"
                          className={`text-xs px-2.5 py-0.5 rounded-full font-bold tabular-nums ${
                            dailyDelta === null
                              ? "bg-slate-100 text-slate-500 dark:bg-gray-700 dark:text-gray-300"
                              : isDailyPositive
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400"
                              : "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400"
                          }`}
                        >
                          {formatChangePct(dailyDelta)} &bull; Sesión
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {HOME_TIMEFRAMES.map((range) => {
                          const active = timeframe === range;
                          return (
                            <button
                              key={range}
                              type="button"
                              onClick={() => setTimeframe(range)}
                              className={`relative px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                                active
                                  ? darkMode
                                    ? "text-blue-300"
                                    : "text-blue-600"
                                  : darkMode
                                  ? "text-gray-400 hover:bg-gray-700"
                                  : "text-[#646E82] hover:bg-gray-50"
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="overview-tf-pill"
                                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                                  className={`absolute inset-0 rounded-lg ${
                                    darkMode ? "bg-blue-500/20" : "bg-blue-50"
                                  }`}
                                />
                              )}
                              <span className="relative z-10">{range}</span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => setRefreshTick((t) => t + 1)}
                        title="Actualizar cotizaciones"
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          darkMode
                            ? "border-gray-700 text-gray-300 hover:bg-gray-700"
                            : "border-[#EAECEF] text-[#646E82] hover:bg-slate-50"
                        }`}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${overviewLoading || ohlcvLoading ? "animate-spin" : ""}`} />
                      </button>

                      {selectedMarket && (
                        <button
                          type="button"
                          onClick={() => setQuoteAsset(selectedMarket)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer transition-colors"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          <span>Cotizar</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Period Stats Strip (Period High / Period Low / Period Return) */}
                  <div className="grid grid-cols-3 gap-3">
                    {ohlcvLoading ? (
                      [0, 1, 2].map((i) => <div key={i} className="h-12 rounded-xl hso-skeleton" />)
                    ) : (
                      <>
                        <div
                          className={`px-3.5 py-2 rounded-xl border ${
                            darkMode ? "bg-gray-900/40 border-gray-700" : "bg-slate-50/80 border-[#EAECEF]"
                          }`}
                        >
                          <div className={`text-[10px] font-semibold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                            Period High ({timeframe})
                          </div>
                          <div className={`text-sm font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                            {periodStats ? formatMarketPrice(periodStats.periodHigh, selectedMarket?.unit) : "—"}
                          </div>
                        </div>
                        <div
                          className={`px-3.5 py-2 rounded-xl border ${
                            darkMode ? "bg-gray-900/40 border-gray-700" : "bg-slate-50/80 border-[#EAECEF]"
                          }`}
                        >
                          <div className={`text-[10px] font-semibold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                            Period Low ({timeframe})
                          </div>
                          <div className={`text-sm font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                            {periodStats ? formatMarketPrice(periodStats.periodLow, selectedMarket?.unit) : "—"}
                          </div>
                        </div>
                        <div
                          className={`px-3.5 py-2 rounded-xl border ${
                            darkMode ? "bg-gray-900/40 border-gray-700" : "bg-slate-50/80 border-[#EAECEF]"
                          }`}
                        >
                          <div className={`text-[10px] font-semibold uppercase ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                            Retorno ({timeframe})
                          </div>
                          <div
                            className={`text-sm font-bold tabular-nums ${
                              !periodStats || periodStats.periodReturn === null
                                ? "text-gray-400"
                                : periodStats.periodReturn >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-red-600 dark:text-red-400"
                            }`}
                          >
                            {formatChangePct(periodStats?.periodReturn)}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Single Fluid TradingView Historical Canvas */}
                  <InteractivePriceChart
                    symbol={activeSymbol}
                    timeframe={timeframe}
                    points={ohlcv?.points || []}
                    loading={ohlcvLoading}
                    heightClassName="h-[46vh] min-h-[320px] max-h-[500px]"
                    unit={selectedMarket?.unit || "USD/bbl"}
                    accentPositive={isChartPositive}
                    sox404={ohlcv?.sox404}
                    liveTick={liveTick}
                  />

                  {selectedMarket && (
                    <div
                      className={`pt-3 border-t flex flex-wrap items-center justify-between gap-3 text-[11px] ${
                        darkMode ? "border-gray-700 text-gray-400" : "border-[#EAECEF] text-[#646E82]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <span>
                          <strong>Fuente:</strong> {selectedMarket.source}
                        </span>
                        <span>
                          <strong>Categoría:</strong> {selectedMarket.category}
                        </span>
                        {ohlcv && ohlcv.points.length >= 2 && (
                          <span className="tabular-nums">
                            <strong>Rango:</strong> {ohlcv.points[0].date} &rarr; {ohlcv.points[ohlcv.points.length - 1].date} ({ohlcv.points.length} pts)
                          </span>
                        )}
                        {selectedMarket.basin_hub && (
                          <span>
                            <strong>Hub:</strong> {selectedMarket.basin_hub}
                          </span>
                        )}
                        {selectedMarket.api_gravity !== null && (
                          <span className="tabular-nums">
                            <strong>°API:</strong> {selectedMarket.api_gravity}
                          </span>
                        )}
                        {selectedMarket.sulfur_pct !== null && (
                          <span className="tabular-nums">
                            <strong>%S:</strong> {selectedMarket.sulfur_pct}
                          </span>
                        )}
                      </div>
                      <div className="inline-flex items-center gap-1.5 font-mono">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                        <span>SHA-256: {selectedMarket.integrity_hash.slice(0, 12)}…</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Right (32%): Markets List with Physical vs Digital Unified Filter */}
                <div
                  className={`w-full xl:w-[32%] p-5 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col transition-colors duration-200 ${
                    darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
                  }`}
                >
                  <div className="flex flex-col gap-3 mb-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className={`text-lg font-semibold ${darkMode ? "text-gray-100" : "text-[#0D1D3A]"}`}>
                        Markets
                      </h2>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {overview?.counts.filtered ?? 0} Activos
                      </span>
                    </div>

                    {/* Scope Switch: Físicos (Oil & Gas) vs Digital (+200 Commodities) */}
                    <div
                      className={`grid grid-cols-2 p-1 rounded-xl border ${
                        darkMode ? "bg-gray-900 border-gray-700" : "bg-slate-100 border-slate-200"
                      }`}
                    >
                      {(
                        [
                          {
                            key: "physical" as MarketScope,
                            label: `Físicos (${overview?.counts.physical ?? "—"})`,
                          },
                          {
                            key: "all" as MarketScope,
                            label: `Digital (${overview?.counts.all ?? "—"})`,
                          },
                        ]
                      ).map((tab) => {
                        const active = scope === tab.key;
                        return (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => {
                              setScope(tab.key);
                              setSelectedCategory("All");
                            }}
                            className={`relative py-1.5 px-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                              active
                                ? "text-white"
                                : darkMode
                                ? "text-gray-300 hover:text-white"
                                : "text-[#646E82] hover:text-[#0D1D3A]"
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="home-scope-pill"
                                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                                className="absolute inset-0 rounded-lg bg-[#0D1D3A] dark:bg-red-600"
                              />
                            )}
                            <span className="relative z-10 tabular-nums">{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Category Filter Chips */}
                    <div className="flex flex-wrap gap-1.5">
                      {categories.slice(0, 7).map((cat) => {
                        const active = selectedCategory === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setSelectedCategory(cat)}
                            className={`relative text-[11px] px-2.5 py-1 font-semibold rounded-md transition-colors cursor-pointer ${
                              active
                                ? "text-white"
                                : darkMode
                                ? "bg-gray-700 text-gray-300 hover:bg-gray-600"
                                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="home-cat-pill"
                                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                                className="absolute inset-0 rounded-md bg-red-600"
                              />
                            )}
                            <span className="relative z-10">{cat}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Search Input */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={streamSearch}
                        onChange={(e) => setStreamSearch(e.target.value)}
                        placeholder="Search markets (WTI, Brent, FT-*)..."
                        className={`w-full pl-8 pr-3 py-2 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-red-500/40 ${
                          darkMode
                            ? "bg-gray-700 border-gray-600 text-gray-100 placeholder:text-gray-400"
                            : "bg-gray-50 border-gray-200 text-gray-800 placeholder:text-gray-400"
                        }`}
                      />
                    </div>
                  </div>

                  {/* Live Scrollable Market List */}
                  {overviewLoading && !sortedOverviewItems.length ? (
                    <div className="space-y-3 flex-1">
                      {[0, 1, 2, 3].map((idx) => (
                        <div key={idx} className="h-[68px] w-full rounded-xl hso-skeleton" />
                      ))}
                    </div>
                  ) : !sortedOverviewItems.length ? (
                    <div
                      className={`flex-1 min-h-[220px] rounded-xl border border-dashed flex items-center justify-center p-4 text-center text-xs ${
                        darkMode ? "border-gray-700 text-gray-400" : "border-slate-200 text-[#646E82]"
                      }`}
                    >
                      {sourceStatus === "SOURCE_UNAVAILABLE"
                        ? "FuelTrack no disponible en este momento."
                        : "Sin activos coincidentes para este filtro."}
                    </div>
                  ) : (
                    <div className="space-y-2 flex-1 min-h-0 max-h-[56vh] overflow-y-auto pr-1 pagination-thin-scroll">
                      {sortedOverviewItems.map((item) => {
                        const isSel = selectedMarket?.symbol === item.symbol;
                        const chg = item.change_pct;
                        const hasChg = chg !== null && chg !== undefined;
                        const pos = (chg ?? 0) >= 0;
                        const fav = isFavorite(item.symbol);
                        return (
                          <div
                            key={item.symbol}
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedMarket(item)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedMarket(item);
                              }
                            }}
                            className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                              isSel
                                ? darkMode
                                  ? "bg-red-900/25 border-red-500/60"
                                  : "bg-red-50/70 border-red-300"
                                : darkMode
                                ? "bg-gray-900/40 border-gray-700/80 hover:border-gray-600"
                                : "bg-slate-50/70 border-[#EAECEF] hover:bg-white hover:border-slate-300"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => toggleFavorite(item.symbol, e)}
                                  title={fav ? "Quitar de favoritos" : "Agregar a favoritos"}
                                  className="shrink-0 hover:scale-110 transition-transform cursor-pointer"
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${
                                      fav
                                        ? "fill-amber-400 text-amber-500"
                                        : darkMode
                                        ? "text-gray-600 hover:text-amber-400"
                                        : "text-slate-300 hover:text-amber-400"
                                    }`}
                                  />
                                </button>
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    item.is_physical_eligible ? "bg-emerald-500" : "bg-slate-400"
                                  }`}
                                  title={item.is_physical_eligible ? "Físico Elegible" : "Referencia"}
                                />
                                <span className="text-[11px] font-mono font-bold text-red-600 dark:text-red-400 truncate">
                                  {item.symbol}
                                </span>
                              </div>
                              <p
                                className={`text-xs font-semibold truncate mt-0.5 ${
                                  darkMode ? "text-gray-100" : "text-[#0D1D3A]"
                                }`}
                              >
                                {item.name}
                              </p>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              <PriceSparkline
                                points={item.sparkline}
                                width={60}
                                height={22}
                              />
                              <div className="text-right">
                                <div className={`text-xs font-bold tabular-nums ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                                  {formatMarketPrice(item.price, item.unit)}
                                </div>
                                <div
                                  className={`text-[10px] font-bold tabular-nums ${
                                    !hasChg
                                      ? "text-slate-400"
                                      : pos
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-red-600 dark:text-red-400"
                                  }`}
                                >
                                  {formatChangePct(chg)}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Visual Express KYC Modal (2-side document upload + SHA-256 verification) */}
      <KycExpressModal
        open={showKYCModal}
        onClose={() => setShowKYCModal(false)}
        defaultFullName={[user?.first_name, user?.last_name].filter(Boolean).join(" ")}
        currentStatus={user?.kyc_status || "UNVERIFIED"}
        onSubmitted={() => {
          refreshProfile().catch(() => undefined);
          fetchKycStatus()
            .then((res) => setKycRecord(res))
            .catch(() => undefined);
        }}
      />

      {/* FuelTrack SOX 404 Quoting Engine Modal */}
      <FuelTrackQuoteModal
        asset={quoteAsset}
        initialMode={scope === "physical" ? "physical" : "digital"}
        onClose={() => setQuoteAsset(null)}
      />
    </DashboardLayout>
  );
};

export default DashboardHomePage;
