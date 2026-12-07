import React, { useState } from "react";
import { BarChart2, Lock, ShieldCheck, Sparkles, Star } from "lucide-react";
import { MarketItem, formatChangePct, formatMarketPrice } from "../../services/marketApi";
import { useLanguage } from "../../context/LanguageContext";
import { useMarketFavorites } from "../../hooks/useMarketFavorites";
import { P2P_TEST_MODE } from "./p2pConfig";

interface P2PBoardPanelProps {
  selectedMarket: MarketItem | null;
  darkMode: boolean;
  showMarkets: boolean;
  onToggleMarkets: () => void;
}

const P2PBoardPanel: React.FC<P2PBoardPanelProps> = ({
  selectedMarket,
  darkMode,
  showMarkets,
  onToggleMarkets,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { isFavorite, toggleFavorite } = useMarketFavorites();
  const [tradeType, setTradeType] = useState<"buy" | "sell">("buy");

  if (!selectedMarket) {
    return (
      <div className={`flex items-center justify-center h-full p-8 ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-2xl bg-red-600/10 text-red-500 flex items-center justify-center mx-auto mb-4 border border-red-500/20 shadow-md">
            <Sparkles className="w-8 h-8" />
          </div>
          <h3 className={`text-base font-bold mb-1 ${darkMode ? "text-white" : "text-slate-900"}`}>
            {isEn ? "Select a Commodity" : "Selecciona un Commodity"}
          </h3>
          <p className="text-xs opacity-75">
            {isEn
              ? "Choose an active FuelTrack feed from the right panel to preview P2P layout & reference pricing."
              : "Elige un commodity en nuestro Market del panel lateral para visualizar el tablero P2P y su precio de referencia."}
          </p>
        </div>
      </div>
    );
  }

  const isUp = (selectedMarket.change_pct ?? 0) >= 0;

  return (
    <div className={`flex flex-col h-full select-none ${darkMode ? "bg-[#060a12]" : "bg-slate-50/60"}`}>
      {/* Executive Market Hero Header */}
      <div
        className={`px-6 py-4 border-b transition-colors ${
          darkMode
            ? "bg-[#080d16] border-slate-800/80 shadow-md shadow-black/20"
            : "bg-white border-slate-200 shadow-sm"
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex-1 min-w-0 pr-2">
            <div className="flex flex-wrap items-center gap-2.5 mb-1">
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
                className="p-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:bg-amber-500/15 hover:scale-105 transition-all cursor-pointer shrink-0"
              >
                <Star
                  className={`w-4 h-4 ${
                    isFavorite(selectedMarket.symbol)
                      ? "fill-amber-400 text-amber-500"
                      : darkMode
                      ? "text-slate-400 hover:text-amber-400"
                      : "text-slate-400 hover:text-amber-500"
                  }`}
                />
              </button>
              <h2
                className={`text-lg sm:text-xl font-black tracking-tight truncate max-w-full sm:max-w-[65%] ${
                  darkMode ? "text-white" : "text-slate-900"
                }`}
                title={selectedMarket.name}
              >
                {selectedMarket.name}
              </h2>
              <span
                className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                  darkMode
                    ? "bg-sky-500/10 text-sky-400 border-sky-500/20"
                    : "bg-sky-50 text-sky-700 border-sky-200"
                }`}
              >
                {selectedMarket.symbol}
              </span>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-bold border tabular-nums ${
                  isUp
                    ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                    : "bg-rose-500/10 text-rose-500 border-rose-500/25"
                }`}
              >
                {formatChangePct(selectedMarket.change_pct)}
              </span>
              <span
                className={`text-sm font-mono font-black tabular-nums ${
                  darkMode ? "text-slate-200" : "text-slate-800"
                }`}
              >
                {formatMarketPrice(selectedMarket.price, selectedMarket.unit)}{" "}
                <span className="text-[11px] font-semibold opacity-70">{selectedMarket.unit}</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`flex items-center gap-1 font-semibold ${darkMode ? "text-emerald-400" : "text-emerald-600"}`}>
                <ShieldCheck size={13} />
                <span>{isEn ? "FuelTrack Live Reference" : "Referencia Viva FuelTrack"}</span>
              </span>
              <span className="opacity-40">&bull;</span>
              <span className={darkMode ? "text-slate-400" : "text-slate-500"}>
                {selectedMarket.basin_hub || selectedMarket.category}
              </span>
            </div>
          </div>

          {/* Controls: Markets Toggle + Buy / Sell Visual Switch */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleMarkets}
              className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer ${
                showMarkets
                  ? darkMode
                    ? "border-slate-700 bg-slate-800/80 text-white"
                    : "border-slate-300 bg-slate-100 text-slate-800"
                  : darkMode
                  ? "border-slate-800 bg-[#0b101b] text-slate-400 hover:text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:text-slate-900 shadow-xs"
              }`}
            >
              <BarChart2 size={14} className={showMarkets ? "text-red-500" : ""} />
              <span className="hidden sm:inline">
                {showMarkets
                  ? isEn
                    ? "Hide Market"
                    : "Ocultar Market"
                  : isEn
                  ? "Show Market"
                  : "Ver Market"}
              </span>
            </button>

            <div
              className={`flex items-center p-1 rounded-2xl border shadow-inner ${
                darkMode ? "bg-slate-950/80 border-slate-800" : "bg-slate-100 border-slate-200"
              }`}
            >
              <button
                type="button"
                onClick={() => setTradeType("buy")}
                className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 cursor-pointer ${
                  tradeType === "buy"
                    ? "bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-md shadow-emerald-950/30"
                    : darkMode
                    ? "text-slate-400 hover:text-white"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {isEn ? "Buy" : "Comprar"}
              </button>
              <button
                type="button"
                onClick={() => setTradeType("sell")}
                className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 cursor-pointer ${
                  tradeType === "sell"
                    ? "bg-gradient-to-r from-red-600 via-red-500 to-rose-600 text-white shadow-md shadow-red-950/30"
                    : darkMode
                    ? "text-slate-400 hover:text-white"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {isEn ? "Sell" : "Vender"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Board Body */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
        <div
          className={`rounded-2xl border transition-all ${
            darkMode
              ? "bg-[#080d16] border-slate-800/80 shadow-xl shadow-black/30"
              : "bg-white border-slate-200 shadow-sm"
          }`}
        >
          {/* Protected Escrow Sub-banner */}
          <div
            className={`px-6 py-2.5 border-b flex items-center justify-between text-xs ${
              darkMode
                ? "border-slate-800/80 bg-[#0e1626]/80 text-slate-300"
                : "border-slate-100 bg-slate-50 text-slate-600"
            }`}
          >
            <div className="flex items-center gap-2">
              <Lock size={13} className="text-red-500" />
              <span className="font-semibold">
                {isEn ? "HSO Smart Escrow Custody:" : "Custodia Escrow Inteligente HSO:"}
              </span>
              <span className="text-[11px] opacity-80">
                {isEn
                  ? "Funds remain secured until delivery is verified by both parties."
                  : "Los fondos permanecen bajo custodia verificada hasta confirmar la entrega."}
              </span>
            </div>
            <span className="text-[11px] font-bold text-emerald-500 hidden sm:inline">
              {isEn ? "0% P2P Fee" : "0% Comisión P2P"}
            </span>
          </div>

          {/* 5-Column P2P Board Structure */}
          <div className="overflow-x-auto pagination-thin-scroll">
            <div className="min-w-[740px]">
              <div
                className={`grid grid-cols-[2.2fr_1.3fr_1.5fr_1.6fr_1.2fr] gap-4 px-6 py-3.5 border-b text-[11px] font-bold uppercase tracking-wider ${
                  darkMode
                    ? "border-slate-800 bg-[#0b101b] text-slate-400"
                    : "border-slate-100 bg-slate-50 text-slate-500"
                }`}
              >
                <span>{isEn ? "Counterparty / Desk" : "Comerciante / Oferente"}</span>
                <span>{isEn ? "Price / Unit" : "Precio / Unidad"}</span>
                <span>{isEn ? "Available & Limits" : "Disponible & Límites"}</span>
                <span>{isEn ? "Settlement Methods" : "Métodos de Pago"}</span>
                <span className="text-right pr-2">{isEn ? "Action" : "Acción"}</span>
              </div>

              {/* Empty State — Zero static preview rows; awaits live P2P DB offers when enabled */}
              <div
                data-p2p-mode={P2P_TEST_MODE ? "visual" : "live"}
                className={`flex flex-col items-center justify-center py-14 px-6 text-center ${
                  darkMode ? "bg-[#080d16]" : "bg-white"
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-3 border ${
                    darkMode
                      ? "bg-slate-900 border-slate-800 text-slate-500"
                      : "bg-slate-50 border-slate-200 text-slate-400"
                  }`}
                >
                  <Sparkles className="w-5 h-5" />
                </div>
                <h4 className={`text-sm font-bold mb-1 ${darkMode ? "text-slate-200" : "text-slate-800"}`}>
                  {isEn
                    ? `No active P2P offers for ${selectedMarket.symbol}`
                    : `No hay ofertas P2P activas para ${selectedMarket.symbol}`}
                </h4>
                <p className={`text-xs max-w-md ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
                  {isEn
                    ? `Published counterparty ${tradeType === "buy" ? "sell" : "buy"} offers for ${selectedMarket.name} will appear here.`
                    : `Las ofertas activas de contrapartes para ${selectedMarket.name} aparecerán aquí cuando se publiquen.`}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default P2PBoardPanel;
