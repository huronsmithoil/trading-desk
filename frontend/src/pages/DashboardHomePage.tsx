import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, Search, ShieldAlert, X } from "lucide-react";
import DashboardLayout, { DashboardSectionKey } from "../layouts/DashboardLayout";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

type TimeFrame = "1W" | "1M" | "1Y" | "ALL";
type OilGasCategory = "All (93)" | "Crude Oil (86)" | "Natural Gas & NGLs (7)";

const TIMEFRAME_DATES: Record<TimeFrame, string[]> = {
  "1W": ["25 nov", "26 nov", "27 nov", "28 nov", "29 nov", "30 nov", "1 dic"],
  "1M": ["4 nov", "8 nov", "12 nov", "16 nov", "20 nov", "24 nov", "28 nov", "1 dic"],
  "1Y": ["Ene", "Mar", "May", "Jul", "Sep", "Nov", "Dic"],
  ALL: ["2022", "2023", "2024", "2025", "2026"],
};

const DashboardHomePage: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const { darkMode } = useTheme();

  const [activeSection, setActiveSection] = useState<DashboardSectionKey>("Home");
  const [timeframe, setTimeframe] = useState<TimeFrame>("1M");
  const [oilGasCategory, setOilGasCategory] = useState<OilGasCategory>("All (93)");
  const [streamSearch, setStreamSearch] = useState("");
  const [showKYCModal, setShowKYCModal] = useState(false);

  useEffect(() => {
    refreshProfile().catch(() => undefined);
  }, [refreshProfile]);

  const isKycApproved = user?.kyc_status === "APPROVED";

  return (
    <DashboardLayout activeSection={activeSection} onSelectSection={setActiveSection}>
      <div className="max-w-[1600px] mx-auto flex flex-col gap-6">
        {/* Identity Verification (KYC) Banner matching Image 2 */}
        {!isKycApproved && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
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

        {/* Section-specific view when user navigates outside Home */}
        {activeSection !== "Home" && (
          <motion.div
            key={activeSection}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className={`p-6 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] ${
              darkMode ? "bg-gray-800 border-gray-700 text-gray-100" : "bg-white border-[#EAECEF] text-[#0D1D3A]"
            }`}
          >
            <h2 className="text-lg font-bold mb-1">{activeSection}</h2>
            <p className={`text-sm ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {activeSection === "Oil & Gas Physical"
                ? "Catálogo soberano de 93 corrientes físicas Oil & Gas (86 Crudos FT-CRU + 7 Gas/NGLs FT-NG/NGL) listo para conectar con ArgusFK_2 en Fase 1B."
                : "Vista preparada dentro de la arquitectura HSO Trading. Selecciona Home en el menú lateral para regresar al tablero principal."}
            </p>
          </motion.div>
        )}

        {/* TOP SECTION: Overview Chart (Left 60%) + 2x2 Shimmer Skeleton Cards (Right 40%) */}
        <div className="flex flex-col xl:flex-row gap-6">
          {/* Physical Oil & Gas Overview Card */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26 }}
            className={`xl:w-3/5 p-6 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col justify-between transition-colors duration-200 ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
            }`}
          >
            <div className="flex flex-wrap justify-between items-start gap-4 mb-3">
              <div>
                <h2 className={`text-base sm:text-lg font-semibold ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
                  Physical Oil &amp; Gas Overview
                </h2>
                <div className="flex items-end gap-3 mt-1">
                  <span
                    className={`text-3xl font-bold tabular-nums tracking-tight ${
                      darkMode ? "text-white" : "text-[#0D1D3A]"
                    }`}
                  >
                    $0.00
                  </span>
                  <span className="text-sm font-semibold text-emerald-500 mb-1 tabular-nums">+0.00%</span>
                </div>
              </div>

              {/* Animated Timeframe Selector (1W | 1M | 1Y | ALL) */}
              <div className="flex items-center gap-1.5">
                {(["1W", "1M", "1Y", "ALL"] as TimeFrame[]).map((range) => {
                  const active = timeframe === range;
                  return (
                    <button
                      key={range}
                      type="button"
                      onClick={() => setTimeframe(range)}
                      className={`relative px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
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
            </div>

            {/* Clean Zero-Mock Baseline Chart */}
            <div className="flex-1 min-h-[210px] flex flex-col justify-between pt-4">
              <div className="relative flex-1 flex items-center">
                <svg
                  viewBox="0 0 600 150"
                  preserveAspectRatio="none"
                  className="w-full h-[160px] overflow-visible"
                  aria-label="Physical Oil and Gas Overview Baseline"
                >
                  <defs>
                    <linearGradient id="hsoOverviewFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {/* Subtle horizontal gridlines */}
                  <line
                    x1="0"
                    y1="25"
                    x2="600"
                    y2="25"
                    stroke={darkMode ? "#374151" : "#EAECEF"}
                    strokeDasharray="4 4"
                  />
                  <line
                    x1="0"
                    y1="125"
                    x2="600"
                    y2="125"
                    stroke={darkMode ? "#374151" : "#EAECEF"}
                    strokeDasharray="4 4"
                  />
                  {/* Baseline Fill & Emerald Line */}
                  <path d="M 0 75 L 600 75 L 600 150 L 0 150 Z" fill="url(#hsoOverviewFill)" />
                  <motion.line
                    key={timeframe}
                    initial={{ pathLength: 0.2, opacity: 0.6 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{ duration: 0.35, ease: "easeOut" }}
                    x1="0"
                    y1="75"
                    x2="600"
                    y2="75"
                    stroke="#10B981"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>

              <div
                className={`flex justify-between text-[11px] pt-2 tabular-nums ${
                  darkMode ? "text-gray-400" : "text-[#646E82]"
                }`}
              >
                {TIMEFRAME_DATES[timeframe].map((lbl) => (
                  <span key={lbl}>{lbl}</span>
                ))}
              </div>
            </div>
          </motion.div>

          {/* 2x2 Shimmer Skeleton Grid matching Image 2 */}
          <div className="xl:w-2/5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: idx * 0.04 }}
                className={`h-[132px] rounded-2xl border p-4 flex flex-col justify-between ${
                  darkMode ? "bg-gray-800/80 border-gray-700" : "bg-white border-[#EAECEF] shadow-[0_4px_20px_rgba(0,0,0,0.03)]"
                }`}
              >
                <div className="h-full w-full rounded-xl hso-skeleton" />
              </motion.div>
            ))}
          </div>
        </div>

        {/* BOTTOM SECTION: Benchmark Canvas (Left 70%) + Physical Oil & Gas Selector (Right 30%) */}
        <div className="flex flex-col xl:flex-row gap-6">
          {/* Left: Physical Benchmark Canvas */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.08 }}
            className={`xl:w-[70%] p-6 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col transition-colors duration-200 ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
            }`}
          >
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <h2 className={`text-lg sm:text-xl font-bold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
                  Oil &amp; Gas Physical Benchmark
                </h2>
                <span className={`text-sm font-semibold tabular-nums ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
                  -
                </span>
                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400 tabular-nums">
                  +0.00%
                </span>
              </div>
              <span
                className={`hidden sm:inline-flex text-[11px] font-semibold px-2.5 py-1 rounded-lg ${
                  darkMode ? "bg-gray-700/80 text-gray-300" : "bg-slate-100 text-slate-600"
                }`}
              >
                Precio FuelTrack &bull; Fase 1B
              </span>
            </div>

            <div className="flex-1 min-h-[340px] w-full rounded-xl hso-skeleton" />
          </motion.div>

          {/* Right: Physical Oil & Gas Panel (Strictly NO Markets/Argus/Yahoo/DTN/Crypto/Metals) */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.12 }}
            className={`xl:w-[30%] p-6 rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col transition-colors duration-200 ${
              darkMode ? "bg-gray-800 border-gray-700" : "bg-white border-[#EAECEF]"
            }`}
          >
            <div className="flex flex-col gap-3 mb-5">
              <div className="flex items-center justify-between">
                <h2 className={`text-lg font-semibold ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
                  Physical Oil &amp; Gas
                </h2>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  93 Streams
                </span>
              </div>

              {/* Animated Category Filter Chips (Crude & Gas Only) */}
              <div className="flex flex-wrap gap-2">
                {(["All (93)", "Crude Oil (86)", "Natural Gas & NGLs (7)"] as OilGasCategory[]).map((cat) => {
                  const active = oilGasCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setOilGasCategory(cat)}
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
                          layoutId="oilgas-cat-pill"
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
                  placeholder="Search Oil & Gas streams (FT-*)..."
                  className={`w-full pl-8 pr-3 py-2 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-red-500/40 ${
                    darkMode
                      ? "bg-gray-700 border-gray-600 text-gray-100 placeholder:text-gray-400"
                      : "bg-gray-50 border-gray-200 text-gray-800 placeholder:text-gray-400"
                  }`}
                />
              </div>
            </div>

            {/* Shimmer Skeleton List matching Image 2 */}
            <div className="space-y-3 flex-1">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="h-[74px] w-full rounded-xl hso-skeleton" />
              ))}
            </div>
          </motion.div>
        </div>
      </div>

      {/* Inline KYC Status Modal */}
      <AnimatePresence>
        {showKYCModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setShowKYCModal(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18 }}
              className={`relative z-10 w-full max-w-md rounded-2xl border p-6 shadow-2xl ${
                darkMode ? "bg-gray-800 border-gray-700 text-white" : "bg-white border-gray-200 text-gray-900"
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-lg font-bold">Identity Verification (KYC)</h3>
                <button
                  type="button"
                  onClick={() => setShowKYCModal(false)}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className={`text-sm leading-relaxed mb-4 ${darkMode ? "text-gray-300" : "text-gray-600"}`}>
                Tu cuenta <strong>{user?.email}</strong> está confirmada vía <strong>info@hsotrading.com</strong> con estado actual{" "}
                <span className="font-bold text-amber-600 dark:text-amber-400">{user?.kyc_status || "UNVERIFIED"}</span>.
                El expediente KYC corporativo y el enlace bancario se habilitarán junto al flujo físico en la siguiente etapa.
              </p>
              <button
                type="button"
                onClick={() => setShowKYCModal(false)}
                className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold cursor-pointer"
              >
                Entendido
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </DashboardLayout>
  );
};

export default DashboardHomePage;
