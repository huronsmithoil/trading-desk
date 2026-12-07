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
import { useLanguage } from "../context/LanguageContext";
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
import TransactionsBillingPanel from "../components/transactions/TransactionsBillingPanel";
import P2PVisualPanel from "../components/p2p/P2PVisualPanel";
import {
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

const DashboardHomePage: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { favorites, isFavorite, toggleFavorite, sortByFavorites } = useMarketFavorites();

  const [activeSection, setActiveSection] = useState<DashboardSectionKey>("Home");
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
          category: selectedCategory === "__FAVORITES__" ? "All" : selectedCategory,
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
          return (
            res.items.find((x) => favorites.includes(x.symbol.toUpperCase())) ||
            res.items[0] ||
            res.benchmarks[0] ||
            null
          );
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
      category: curCat === "__FAVORITES__" ? "All" : curCat,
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

  // Strict reset & abort controller on every market switch — ALWAYS load ALL history & 1M initial zoom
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

    fetchMarketOhlcv(activeSymbol, "ALL", controller.signal)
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
  }, [activeSymbol, refreshTick]);

  // Real-time FuelTrack SSE snapshot/candle updates backed by shared SWR cache
  useEffect(() => {
    if (!activeSymbol) {
      setLiveTick(null);
      return;
    }
    setLiveTick(null);
    const close = openMarketStream(activeSymbol, (tick) => setLiveTick(tick));
    return close;
  }, [activeSymbol]);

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
    const filteredByFav =
      selectedCategory === "__FAVORITES__" ? items.filter((m) => isFavorite(m.symbol)) : items;
    return sortByFavorites(filteredByFav);
  }, [overview?.items, selectedCategory, isFavorite, sortByFavorites]);

  const homeFavCount = useMemo(
    () => (overview?.items || []).filter((m) => isFavorite(m.symbol)).length,
    [overview?.items, isFavorite]
  );

  const topBenchmarkCards = useMemo(() => {
    const poolMap = new Map<string, MarketItem>();
    for (const item of [...allCatalog, ...(overview?.items || []), ...(overview?.benchmarks || [])]) {
      if (!poolMap.has(item.symbol)) {
        poolMap.set(item.symbol, item);
      }
    }
    const starred: MarketItem[] = [];
    for (const sym of favorites) {
      const match = poolMap.get(sym);
      if (match) starred.push(match);
    }
    const result: MarketItem[] = [...starred.slice(0, 4)];
    for (const bm of overview?.benchmarks || []) {
      if (result.length >= 4) break;
      if (!result.some((r) => r.symbol === bm.symbol)) {
        result.push(bm);
      }
    }
    return result;
  }, [allCatalog, overview?.items, overview?.benchmarks, favorites]);

  const periodStats = useMemo(() => {
    const pts = ohlcv?.points || [];
    if (!pts.length) return null;
    const sliced = pts.filter((p) => p.time >= pts[pts.length - 1].time - 30 * 86400);
    const usePts = sliced.length >= 2 ? sliced : pts;
    const periodHigh = Math.max(...usePts.map((p) => p.high));
    const periodLow = Math.min(...usePts.map((p) => p.low));
    const firstClose = usePts[0]?.close;
    const lastClose = usePts[usePts.length - 1]?.close;
    const periodReturn =
      firstClose > 0
        ? Number((((lastClose - firstClose) / firstClose) * 100).toFixed(2))
        : ohlcv?.change_pct ?? null;
    return { periodHigh, periodLow, periodReturn };
  }, [ohlcv]);

  const isKycApproved = user?.kyc_status === "APPROVED";
  const displayPrice = liveTick?.last_candle?.close ?? selectedMarket?.price ?? ohlcv?.latest_price ?? null;
  const dailyDelta = selectedMarket?.change_pct ?? null;
  const isDailyPositive = (dailyDelta ?? 0) >= 0;
  const isChartPositive = (ohlcv?.change_pct ?? dailyDelta ?? 0) >= 0;
  const sourceStatus = overview?.source_status || "SOURCE_UNAVAILABLE";
  const categories = ["All", "__FAVORITES__", ...(overview?.categories || [])];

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
                <strong>{isEn ? "Identity Verification (KYC):" : "Verificación de Identidad (KYC):"}</strong>{" "}
                {isEn
                  ? "Your account is not verified yet. Complete identity verification inside the dashboard when ready for physical Oil & Gas operations."
                  : "Tu cuenta aún no está verificada. Completa el trámite de identidad dentro del dashboard cuando estés listo para operar crudo y gas físico."}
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
              <span>{isEn ? "Complete KYC" : "Completar KYC"}</span>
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
                title={
                  isEn
                    ? "Market Price — Digital (Papers) & Physical Market"
                    : "Market Price — Mercado Digital (Papers) & Físico"
                }
                subtitle={
                  isEn
                    ? "Choose between Digital Market (+200 unified commodities) or Physical Oil & Gas (92 assets) powered by FuelTrack"
                    : "Elige entre Mercado Digital (+200 commodities unificados) o Mercado Físico Oil & Gas (92 activos) y cotiza con FuelTrack"
                }
                onSelectForChart={handleSelectMarket}
                onOpenInTrading={(item) => {
                  setSelectedMarket(item);
                  setActiveSection("Trading");
                }}
              />
            </motion.div>
          )}

          {activeSection === "Transactions" && (
            <motion.div
              key="section-transactions"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              <TransactionsBillingPanel />
            </motion.div>
          )}

          {activeSection === "P2P" && (
            <motion.div
              key="section-p2p"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              <P2PVisualPanel markets={allCatalog} loading={allCatalogLoading} />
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
                    {isEn ? "Module in Preparation · Coming Soon" : "Módulo en Preparación · Próximamente"}
                  </span>
                  <h2 className="text-xl font-bold mt-0.5">
                    {isEn ? "Trading Terminal" : "Terminal de Trading"} {selectedMarket ? `— ${selectedMarket.symbol}` : ""}
                  </h2>
                  <p className={`text-xs mt-1 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    {isEn
                      ? "Live Papers order execution and active desk order book will be enabled in this workspace soon."
                      : "La ejecución de órdenes Papers y libro operativo se habilitará próximamente en esta vista."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSection("Market Price")}
                  className="px-4 py-2 rounded-xl bg-[#0D1D3A] hover:bg-[#152c54] dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                >
                  {isEn ? "Back to Market Price" : "Volver a Market Price"}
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
                  <h2 className="text-xl font-bold">
                    {isEn ? "Due Diligence & Identity Verification (KYC)" : "Due Diligence y Verificación de Identidad (KYC)"}
                  </h2>
                  <p className={`text-xs mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    {isEn
                      ? "Encrypted Express identity verification required to unlock physical Oil & Gas orders."
                      : "Trámite Express cifrado con validación de identidad para habilitar órdenes físicas Oil & Gas."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowKYCModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0D1321] text-xs font-extrabold cursor-pointer transition-colors"
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>
                    {kycRecord?.has_submission
                      ? isEn
                        ? "Update KYC Documents"
                        : "Actualizar Documentos KYC"
                      : isEn
                      ? "Complete Express KYC"
                      : "Completar KYC Express"}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className={`p-4 rounded-xl border ${darkMode ? "bg-gray-900/50 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                  <div className="opacity-70 uppercase font-semibold text-[10px]">
                    {isEn ? "Current Status" : "Estado Actual"}
                  </div>
                  <div className="text-base font-bold mt-1 text-amber-500">
                    {kycRecord?.kyc_status || user?.kyc_status || "UNVERIFIED"}
                  </div>
                </div>
                <div className={`p-4 rounded-xl border ${darkMode ? "bg-gray-900/50 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                  <div className="opacity-70 uppercase font-semibold text-[10px]">
                    {isEn ? "Submitted Document" : "Documento Enviado"}
                  </div>
                  <div className="text-sm font-bold mt-1">
                    {kycRecord?.has_submission
                      ? `${String(kycRecord.document_type || "").toUpperCase()} (${kycRecord.front_filename || (isEn ? "Front" : "Anverso")})`
                      : isEn
                      ? "No files uploaded"
                      : "Sin archivos enviados"}
                  </div>
                </div>
                <div className={`p-4 rounded-xl border ${darkMode ? "bg-gray-900/50 border-gray-700" : "bg-slate-50 border-[#EAECEF]"}`}>
                  <div className="opacity-70 uppercase font-semibold text-[10px]">
                    {isEn ? "Document Validation" : "Validación Documental"}
                  </div>
                  <div className="text-xs font-medium mt-1.5 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>
                      {kycRecord?.front_sha256
                        ? isEn
                          ? "Document uploaded & validated"
                          : "Documento cargado y validado"
                        : isEn
                        ? "Pending upload"
                        : "Pendiente de carga"}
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
            activeSection !== "Transactions" &&
            activeSection !== "P2P" &&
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
                  {isEn
                    ? "Module prepared inside HSO Trading architecture. Select Home, Dashboards, Market Price, Transactions, P2P, Portfolio, News or Due Diligence."
                    : "Módulo preparado dentro de la arquitectura HSO Trading. Selecciona Inicio, Tableros, Market Price, Transacciones, P2P, Portafolio, Noticias o Due Diligence."}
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
                  title={isEn ? "Syncing Benchmarks & FuelTrack Terminal" : "Sincronizando Benchmarks & Terminal FuelTrack"}
                  subtitle={
                    isEn
                      ? "Loading live pricing, full historical candles & 1M sparklines..."
                      : "Cargando precios en vivo, históricos de velas y sparklines 1M..."
                  }
                  steps={
                    isEn
                      ? ["Live Feed", "Full History", "1M Zoom Ready"]
                      : ["Feed en Vivo", "Histórico Completo", "Zoom 1M Listo"]
                  }
                  activeStep={1}
                />
              )}
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {overviewLoading && !topBenchmarkCards.length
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
                  : topBenchmarkCards.map((bm, idx) => {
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
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => toggleFavorite(bm.symbol, e)}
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
                        {selectedMarket && (
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(selectedMarket.symbol, e)}
                            aria-label={
                              isFavorite(selectedMarket.symbol)
                                ? isEn
                                  ? "Remove from favorites"
                                  : "Quitar de favoritos"
                                : isEn
                                ? "Add to favorites"
                                : "Agregar a favoritos"
                            }
                            title={
                              isFavorite(selectedMarket.symbol)
                                ? isEn
                                  ? "Remove from favorites"
                                  : "Quitar de favoritos"
                                : isEn
                                ? "Add to favorites"
                                : "Agregar a favoritos"
                            }
                            className="p-1.5 rounded-lg border border-slate-200/80 dark:border-gray-700 hover:bg-amber-500/15 hover:scale-105 transition-all cursor-pointer shrink-0"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                isFavorite(selectedMarket.symbol)
                                  ? "fill-amber-400 text-amber-500"
                                  : darkMode
                                  ? "text-gray-400 hover:text-amber-400"
                                  : "text-slate-400 hover:text-amber-500"
                              }`}
                            />
                          </button>
                        )}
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
                            {selectedMarket.is_physical_eligible
                              ? isEn
                                ? "Physical Eligible"
                                : "Físico Elegible"
                              : "Digital / Paper"}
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
                          title={isEn ? "FuelTrack intraday session delta" : "Variación diaria de sesión FuelTrack"}
                          className={`text-xs px-2.5 py-0.5 rounded-full font-bold tabular-nums ${
                            dailyDelta === null
                              ? "bg-slate-100 text-slate-500 dark:bg-gray-700 dark:text-gray-300"
                              : isDailyPositive
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400"
                              : "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400"
                          }`}
                        >
                          {formatChangePct(dailyDelta)} &bull; {isEn ? "Session" : "Sesión"}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setRefreshTick((t) => t + 1)}
                        title={isEn ? "Refresh prices" : "Actualizar cotizaciones"}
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
                          <span>{isEn ? "Quote" : "Cotizar"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Period Stats Strip (Period High / Period Low / Period Return - 1M Zoom) */}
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
                            {isEn ? "Period High (1M)" : "Máximo Periodo (1M)"}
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
                            {isEn ? "Period Low (1M)" : "Mínimo Periodo (1M)"}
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
                            {isEn ? "Return (1M)" : "Retorno (1M)"}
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

                  {/* Single Fluid TradingView Historical Canvas (Always ALL data, default 1M zoom) */}
                  <InteractivePriceChart
                    symbol={activeSymbol}
                    timeframe="ALL"
                    visibleWindow="1M"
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
                          <strong>{isEn ? "Source:" : "Fuente:"}</strong> {selectedMarket.source}
                        </span>
                        <span>
                          <strong>{isEn ? "Category:" : "Categoría:"}</strong> {selectedMarket.category}
                        </span>
                        {ohlcv && ohlcv.points.length >= 2 && (
                          <span className="tabular-nums">
                            <strong>{isEn ? "Range:" : "Rango:"}</strong> {ohlcv.points[0].date} &rarr; {ohlcv.points[ohlcv.points.length - 1].date} ({ohlcv.points.length} pts)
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
                      <div className="inline-flex items-center gap-1.5 text-[11px]">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                        <span>
                          {isEn ? "Updated:" : "Actualizado:"}{" "}
                          {new Date(selectedMarket.source_timestamp).toLocaleString(isEn ? "en-US" : "es-ES")}
                        </span>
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
                        {overview?.counts.filtered ?? 0} {isEn ? "Assets" : "Activos"}
                      </span>
                    </div>

                    {/* Scope Switch: Physical vs Digital */}
                    <div
                      className={`grid grid-cols-2 p-1 rounded-xl border ${
                        darkMode ? "bg-gray-900 border-gray-700" : "bg-slate-100 border-slate-200"
                      }`}
                    >
                      {(
                        [
                          {
                            key: "physical" as MarketScope,
                            label: `${isEn ? "Physical" : "Físicos"} (${overview?.counts.physical ?? "—"})`,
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
                      {categories.slice(0, 8).map((cat) => {
                        const active = selectedCategory === cat;
                        const isFavTab = cat === "__FAVORITES__";
                        const label = isFavTab
                          ? `${isEn ? "Favorites" : "Favoritos"} (${homeFavCount})`
                          : cat === "All"
                          ? isEn
                            ? "All"
                            : "Todos"
                          : cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setSelectedCategory(cat)}
                            className={`relative text-[11px] px-2.5 py-1 font-semibold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1 ${
                              active
                                ? isFavTab
                                  ? "text-slate-950"
                                  : "text-white"
                                : isFavTab
                                ? darkMode
                                  ? "bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                                  : "bg-amber-50 text-amber-800 hover:bg-amber-100"
                                : darkMode
                                ? "bg-gray-700 text-gray-300 hover:bg-gray-600"
                                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="home-cat-pill"
                                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                                className={`absolute inset-0 rounded-md ${isFavTab ? "bg-amber-500" : "bg-red-600"}`}
                              />
                            )}
                            {isFavTab && <Star className="w-3 h-3 fill-current relative z-10 shrink-0" />}
                            <span className="relative z-10">{label}</span>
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
                        placeholder={isEn ? "Search markets (WTI, Brent, FT-*)..." : "Buscar mercados (WTI, Brent, FT-*)..."}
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
                        ? isEn
                          ? "FuelTrack feed temporarily unavailable."
                          : "FuelTrack no disponible en este momento."
                        : isEn
                        ? "No matching assets for this filter."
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
                                : fav
                                ? darkMode
                                  ? "bg-amber-500/5 border-amber-500/40 hover:border-amber-400/70"
                                  : "bg-amber-50/35 border-amber-300/80 hover:border-amber-400"
                                : darkMode
                                ? "bg-gray-900/40 border-gray-700/80 hover:border-gray-600"
                                : "bg-slate-50/70 border-[#EAECEF] hover:bg-white hover:border-slate-300"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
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
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    item.is_physical_eligible ? "bg-emerald-500" : "bg-slate-400"
                                  }`}
                                  title={
                                    item.is_physical_eligible
                                      ? isEn
                                        ? "Physical Eligible"
                                        : "Físico Elegible"
                                      : isEn
                                      ? "Reference"
                                      : "Referencia"
                                  }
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
