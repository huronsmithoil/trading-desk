import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Move, RotateCcw, Settings, Trash2, X } from "lucide-react";
import { MarketItem } from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";
import { useMarketFavorites } from "../../hooks/useMarketFavorites";
import {
  AssetAllocationWidget,
  BalanceWidget,
  PerformanceWidget,
  PortfolioWidgetSharedProps,
  TrackReferenceWidget,
  TransactionHistoryWidget,
  WatchlistWidget,
} from "./PortfolioWidgets";

export interface WidgetPreferences {
  [key: string]: {
    visible: boolean;
    order: number;
  };
}

const PREFS_STORAGE_KEY = "hso_portfolio_widgets_prefs";

const WIDGET_REGISTRY: Record<
  string,
  { component: React.FC<PortfolioWidgetSharedProps>; labelEs: string; labelEn: string }
> = {
  balance: { component: BalanceWidget, labelEs: "Balance Total", labelEn: "Total Balance" },
  allocation: { component: AssetAllocationWidget, labelEs: "Asignación de Activos", labelEn: "Asset Allocation" },
  performance: { component: PerformanceWidget, labelEs: "Métricas de Rendimiento", labelEn: "Performance Metrics" },
  watchlist: { component: WatchlistWidget, labelEs: "Lista de Seguimiento", labelEn: "Watchlists" },
  track: { component: TrackReferenceWidget, labelEs: "Referencias de Mercado", labelEn: "Track References" },
  history: { component: TransactionHistoryWidget, labelEs: "Historial de Transacciones", labelEn: "Transaction History" },
};

const DEFAULT_PREFS: WidgetPreferences = {
  balance: { visible: true, order: 1 },
  allocation: { visible: true, order: 2 },
  performance: { visible: true, order: 3 },
  watchlist: { visible: true, order: 4 },
  history: { visible: true, order: 5 },
  track: { visible: false, order: 6 },
};

interface PortfolioPanelProps {
  markets: MarketItem[];
  loadingMarkets: boolean;
  onSelectMarket: (item: MarketItem) => void;
  onNavigateMarkets: () => void;
}

const PortfolioPanel: React.FC<PortfolioPanelProps> = ({
  markets,
  loadingMarkets,
  onSelectMarket,
  onNavigateMarkets,
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { favorites } = useMarketFavorites();
  const [preferences, setPreferences] = useState<WidgetPreferences>(DEFAULT_PREFS);
  const [isEditing, setIsEditing] = useState(false);
  const [draggedItem, setDraggedItem] = useState<string | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(PREFS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          setPreferences({ ...DEFAULT_PREFS, ...parsed });
        }
      }
    } catch {
      setPreferences(DEFAULT_PREFS);
    }
  }, []);

  const savePreferences = (next: WidgetPreferences) => {
    setPreferences(next);
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const activeWidgets = Object.keys(WIDGET_REGISTRY)
    .filter((key) => preferences[key]?.visible !== false)
    .sort((a, b) => (preferences[a]?.order || 99) - (preferences[b]?.order || 99));

  const inactiveWidgets = Object.keys(WIDGET_REGISTRY).filter(
    (key) => preferences[key]?.visible === false
  );

  const handleDragStart = (e: React.DragEvent, key: string) => {
    setDraggedItem(key);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent, targetKey: string | null) => {
    e.preventDefault();
    if (targetKey !== hoveredTarget) {
      setHoveredTarget(targetKey);
    }
  };

  const handleDrop = (e: React.DragEvent, targetKey: string | null) => {
    e.preventDefault();
    setHoveredTarget(null);
    if (!draggedItem) return;

    const newPrefs: WidgetPreferences = { ...preferences };
    const getOrder = (k: string) =>
      newPrefs[k]?.order !== undefined ? newPrefs[k].order : activeWidgets.indexOf(k) + 1;

    if (!newPrefs[draggedItem]) {
      newPrefs[draggedItem] = { visible: true, order: getOrder(draggedItem) };
    }

    if (targetKey === "trash") {
      newPrefs[draggedItem].visible = false;
    } else if (targetKey) {
      if (!newPrefs[targetKey]) {
        newPrefs[targetKey] = { visible: true, order: getOrder(targetKey) };
      }
      if (draggedItem !== targetKey) {
        const sortedKeys = [...activeWidgets].sort((a, b) => getOrder(a) - getOrder(b));
        if (!sortedKeys.includes(draggedItem)) {
          sortedKeys.push(draggedItem);
        }
        const oldIdx = sortedKeys.indexOf(draggedItem);
        const newIdx = sortedKeys.indexOf(targetKey);
        sortedKeys.splice(oldIdx, 1);
        sortedKeys.splice(newIdx, 0, draggedItem);
        sortedKeys.forEach((k, idx) => {
          newPrefs[k] = { visible: newPrefs[k]?.visible ?? true, order: idx + 1 };
        });
        newPrefs[draggedItem].visible = true;
      }
    } else if (!newPrefs[draggedItem].visible) {
      newPrefs[draggedItem].visible = true;
      newPrefs[draggedItem].order = Object.keys(newPrefs).length + 1;
    }

    savePreferences(newPrefs);
    setDraggedItem(null);
  };

  const sharedWidgetProps: PortfolioWidgetSharedProps = {
    markets,
    loadingMarkets,
    onSelectMarket,
    onNavigateMarkets,
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className={`text-xl sm:text-2xl font-bold tracking-tight ${darkMode ? "text-white" : "text-[#0D1D3A]"}`}>
            {isEn ? "My Portfolio" : "Mi Portafolio"}
          </h2>
          <p className={`text-xs sm:text-sm mt-0.5 ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
            {isEn
              ? "Manage and track your physical Oil & Gas assets, watchlists, and customizable widgets."
              : "Administra y monitorea tus activos físicos de Oil & Gas, favoritos y widgets personalizables."}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {isEditing && (
            <button
              type="button"
              onClick={() => savePreferences(DEFAULT_PREFS)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? "bg-gray-800 border-gray-700 text-gray-300 hover:bg-gray-700"
                  : "bg-white border-[#EAECEF] text-[#646E82] hover:bg-slate-50"
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isEn ? "Restore Defaults" : "Restaurar Predeterminado"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsEditing((v) => !v)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer ${
              isEditing
                ? "bg-red-600 text-white hover:bg-red-700 shadow-sm"
                : darkMode
                ? "bg-gray-800 text-gray-200 border border-gray-700 hover:bg-gray-700"
                : "bg-white text-[#0D1D3A] border border-[#EAECEF] shadow-2xs hover:bg-slate-50"
            }`}
          >
            {isEditing ? <X className="w-4 h-4" /> : <Settings className="w-4 h-4" />}
            <span>{isEditing ? (isEn ? "Finish Editing" : "Finalizar Edición") : isEn ? "Customize" : "Personalizar"}</span>
          </button>
        </div>
      </div>

      {/* Compact Portfolio KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { id: "bal", label: isEn ? "Wallet Balance" : "Balance de Cuenta", value: "$0.00", accent: "text-[#0D1D3A] dark:text-white" },
          { id: "pos", label: isEn ? "Open Positions" : "Posiciones Abiertas", value: "0", accent: "text-[#0D1D3A] dark:text-white" },
          { id: "watch", label: isEn ? "Watchlist" : "Favoritos", value: String(favorites.length), accent: "text-amber-600 dark:text-amber-400" },
          { id: "pnl", label: isEn ? "Unrealized P&L" : "P&L No Realizado", value: "+$0.00", accent: "text-emerald-600 dark:text-emerald-400" },
        ].map((stat) => (
          <div
            key={stat.id}
            className={`px-4 py-3.5 rounded-2xl border shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between ${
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

      {/* Expandable Customization Tray */}
      <AnimatePresence>
        {isEditing && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
            className={`overflow-hidden rounded-2xl border ${
              darkMode ? "bg-gray-800/70 border-gray-700" : "bg-white border-[#EAECEF] shadow-sm"
            }`}
          >
            <div className="p-5 bg-slate-50/70 dark:bg-gray-900/40">
              <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
                <h3 className={`text-sm font-bold ${darkMode ? "text-gray-200" : "text-[#0D1D3A]"}`}>
                  {isEn ? "Available Widgets" : "Widgets Disponibles"}{" "}
                  <span className={`font-normal text-xs ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
                    {isEn ? "(Drag to portfolio or click + Add)" : "(Arrastra al portafolio o haz clic en + Agregar)"}
                  </span>
                </h3>

                <div
                  onDragOver={(e) => handleDragOver(e, "trash")}
                  onDrop={(e) => handleDrop(e, "trash")}
                  className={`flex items-center justify-center gap-2 px-4 py-2 rounded-xl border-2 border-dashed text-xs font-semibold transition-colors ${
                    hoveredTarget === "trash"
                      ? "border-red-600 bg-red-600/12 text-red-600"
                      : darkMode
                      ? "border-gray-600 text-gray-400"
                      : "border-slate-300 text-[#646E82]"
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{isEn ? "Drop here to remove" : "Suelta aquí para quitar"}</span>
                </div>
              </div>

              {inactiveWidgets.length === 0 ? (
                <p className="text-xs text-[#646E82] dark:text-gray-400 py-4 text-center">
                  {isEn ? "All widgets are active on your board." : "Todos los widgets están activos en tu tablero."}
                </p>
              ) : (
                <div className="flex gap-4 overflow-x-auto pb-2 pagination-thin-scroll">
                  {inactiveWidgets.map((key) => {
                    const WidgetComp = WIDGET_REGISTRY[key].component;
                    return (
                      <div
                        key={`tray-${key}`}
                        draggable
                        onDragStart={(e) => handleDragStart(e, key)}
                        className={`group relative shrink-0 cursor-grab active:cursor-grabbing w-64 h-40 overflow-hidden rounded-2xl border-2 transition-all ${
                          draggedItem === key ? "opacity-50" : "opacity-100 hover:border-red-500"
                        } ${darkMode ? "border-gray-700 bg-gray-800" : "border-[#EAECEF] bg-white"}`}
                      >
                        <div
                          className="absolute inset-0 pointer-events-none origin-top-left"
                          style={{ transform: "scale(0.5)", width: "200%", height: "200%" }}
                        >
                          <WidgetComp {...sharedWidgetProps} />
                        </div>
                        <div className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <Move className="text-white w-6 h-6 drop-shadow-md" />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              savePreferences({
                                ...preferences,
                                [key]: { visible: true, order: Object.keys(preferences).length + 1 },
                              });
                            }}
                            className="absolute right-2 top-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-2.5 py-1 rounded-lg shadow cursor-pointer"
                          >
                            {isEn ? "+ Add" : "+ Agregar"}
                          </button>
                        </div>
                        <div className="absolute bottom-0 inset-x-0 bg-black/65 backdrop-blur-xs text-white text-xs p-1.5 text-center font-semibold pointer-events-none">
                          {isEn ? WIDGET_REGISTRY[key].labelEn : WIDGET_REGISTRY[key].labelEs}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Customizable 3-Column Dense Widget Grid */}
      <div
        className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 grid-flow-row-dense gap-6 min-h-[380px] p-2 -m-2 rounded-2xl transition-colors ${
          isEditing && hoveredTarget === null && draggedItem
            ? darkMode
              ? "bg-white/5 border border-dashed border-gray-600"
              : "bg-black/5 border border-dashed border-slate-300"
            : ""
        }`}
        style={{ gridAutoRows: "minmax(320px, auto)" }}
        onDragOver={(e) => handleDragOver(e, null)}
        onDrop={(e) => handleDrop(e, null)}
      >
        {activeWidgets.map((key) => {
          const WidgetComp = WIDGET_REGISTRY[key].component;
          let spanClasses = "md:col-span-1 lg:col-span-1";
          if (key === "allocation" || key === "performance" || key === "track") {
            spanClasses = "md:col-span-2 lg:col-span-2";
          } else if (key === "history") {
            spanClasses = "md:col-span-2 lg:col-span-3";
          }

          return (
            <motion.div
              key={key}
              layout
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 320, damping: 30 }}
              className={`${spanClasses} relative ${isEditing ? "cursor-grab active:cursor-grabbing" : ""}`}
              draggable={isEditing}
              onDragStart={(e: any) => isEditing && handleDragStart(e, key)}
              onDragOver={(e: any) => {
                e.preventDefault();
                e.stopPropagation();
                if (isEditing) handleDragOver(e, key);
              }}
              onDrop={(e: any) => {
                e.preventDefault();
                e.stopPropagation();
                if (isEditing) handleDrop(e, key);
              }}
            >
              {isEditing && hoveredTarget === key && draggedItem !== key && (
                <div className="absolute inset-0 z-40 rounded-3xl border-4 border-red-600 bg-red-600/15 pointer-events-none flex items-center justify-center">
                  <span className="bg-red-600 text-white font-bold py-1.5 px-3.5 rounded-full text-xs shadow">
                    {isEn ? "Swap Positions" : "Intercambiar Posición"}
                  </span>
                </div>
              )}

              {isEditing && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    savePreferences({
                      ...preferences,
                      [key]: { visible: false, order: preferences[key]?.order ?? 99 },
                    });
                  }}
                  className="absolute -top-2.5 -right-2.5 z-40 bg-red-600 hover:bg-red-700 text-white p-1.5 rounded-full shadow-lg transition-transform hover:scale-110 cursor-pointer"
                  title={isEn ? "Remove Widget" : "Quitar Widget"}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              <div className={`h-full w-full ${isEditing ? "pointer-events-none" : ""}`}>
                <WidgetComp {...sharedWidgetProps} />
              </div>
            </motion.div>
          );
        })}

        {activeWidgets.length === 0 && (
          <div
            className={`col-span-full flex flex-col items-center justify-center p-12 rounded-3xl border-2 border-dashed ${
              darkMode ? "border-gray-700 text-gray-400" : "border-slate-300 text-[#646E82]"
            }`}
          >
            <Settings className="w-10 h-10 mb-3 opacity-45" />
            <p className="text-base font-bold">{isEn ? "No widgets active" : "Sin widgets activos"}</p>
            <p className="text-xs mt-1">
              {isEn ? "Click Customize above to add or restore widgets." : "Haz clic en Personalizar arriba para agregar o restaurar widgets."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default PortfolioPanel;
