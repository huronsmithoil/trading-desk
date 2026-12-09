import React from "react";
import { motion } from "framer-motion";
import { Activity, Compass, ShieldCheck } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";

interface HsoLoadingOverlayProps {
  variant?: "fullscreen" | "panel";
  title?: string;
  subtitle?: string;
  steps?: string[];
  activeStep?: number;
}

const DEFAULT_STEPS_ES = [
  "Conectando Datos de Mercado",
  "Calculando Ruta & Cartografía",
  "Preparando Resumen Logístico",
];

const DEFAULT_STEPS_EN = [
  "Connecting Market Data",
  "Calculating Route & Cartography",
  "Preparing Logistics Summary",
];

/**
 * Branded HSO Trading animated loading overlay giving smooth, legible visual cadence
 * while FuelTrack pricing, routes, and Incoterms settle.
 */
const HsoLoadingOverlay: React.FC<HsoLoadingOverlayProps> = ({
  variant = "panel",
  title,
  subtitle,
  steps,
  activeStep = 1,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const resolvedTitle =
    title ?? (isEn ? "Processing FuelTrack Quote Flow" : "Procesando Flujo de Cotización FuelTrack");
  const resolvedSubtitle =
    subtitle ??
    (isEn
      ? "Synchronizing logistics tariffs, Incoterms 2020 and real-time cartography..."
      : "Sincronizando tarifas logísticas, Incoterms 2020 y cartografía en tiempo real...");
  const resolvedSteps = steps ?? (isEn ? DEFAULT_STEPS_EN : DEFAULT_STEPS_ES);
  const isFull = variant === "fullscreen";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className={
        isFull
          ? `fixed inset-0 z-50 flex items-center justify-center p-6 backdrop-blur-md ${
              darkMode ? "bg-slate-950/88" : "bg-slate-50/92"
            }`
          : `w-full rounded-2xl border p-6 sm:p-8 flex flex-col items-center justify-center text-center shadow-[0_8px_30px_rgba(13,29,58,0.06)] ${
              darkMode ? "bg-gray-900/95 border-gray-700" : "bg-white border-[#EAECEF]"
            }`
      }
    >
      <div
        className={
          isFull
            ? `max-w-lg w-full rounded-3xl border p-8 text-center shadow-2xl ${
                darkMode ? "bg-gray-900 border-gray-700" : "bg-white border-[#EAECEF]"
              }`
            : "max-w-lg w-full flex flex-col items-center"
        }
      >
        {/* Dual Concentric Brand Pulse Ring */}
        <div className="relative mx-auto w-20 h-20 flex items-center justify-center mb-5">
          <motion.span
            animate={{ scale: [1, 1.24, 1], opacity: [0.45, 0.1, 0.45] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            className="absolute inset-0 rounded-full border-2 border-red-600/45"
          />
          <motion.span
            animate={{ rotate: 360 }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "linear" }}
            className="absolute inset-1.5 rounded-full border-2 border-transparent border-t-red-600 border-r-[#0D1D3A] dark:border-r-red-400"
          />
          <div className="w-12 h-12 rounded-2xl bg-[#0D1D3A] dark:bg-red-600 text-white flex items-center justify-center shadow-lg font-extrabold tracking-wider text-xs">
            HSO
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-600/10 text-red-600 dark:text-red-400 text-[10px] font-extrabold uppercase tracking-widest mb-2.5">
          <Activity className="w-3 h-3 animate-pulse" />
          <span>HSO Trading &bull; FuelTrack Engine</span>
        </div>

        <h3 className={`text-base sm:text-lg font-extrabold ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
          {resolvedTitle}
        </h3>
        <p className={`text-xs mt-1.5 max-w-md mx-auto leading-relaxed ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
          {resolvedSubtitle}
        </p>

        {/* Smooth Sweeping Progress Rail */}
        <div
          className={`w-full h-1.5 rounded-full overflow-hidden mt-5 mb-4 ${
            darkMode ? "bg-gray-800" : "bg-slate-100"
          }`}
        >
          <motion.div
            initial={{ x: "-60%" }}
            animate={{ x: "140%" }}
            transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
            className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#0D1D3A] via-red-600 to-emerald-500"
          />
        </div>

        {/* Legible Telemetry Step Pills */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
          {resolvedSteps.map((label, idx) => {
            const done = idx < activeStep;
            const current = idx === activeStep;
            return (
              <div
                key={label}
                className={`px-2.5 py-2 rounded-xl border font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  done
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                    : current
                    ? "bg-red-600/10 border-red-600/35 text-red-600 dark:text-red-400"
                    : darkMode
                    ? "bg-gray-800/70 border-gray-700 text-gray-400"
                    : "bg-slate-50 border-slate-200 text-[#646E82]"
                }`}
              >
                {idx === 1 ? (
                  <Compass className={`w-3 h-3 shrink-0 ${current ? "animate-spin" : ""}`} />
                ) : (
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate">{label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
};

export default HsoLoadingOverlay;
