import React, { useMemo, useState } from "react";
import { BarChart2, ChevronLeft, ChevronRight, Search, Star, X } from "lucide-react";
import { MarketItem, MarketScope, formatChangePct, formatMarketPrice } from "../../services/marketApi";
import { useMarketFavorites } from "../../hooks/useMarketFavorites";
import { useLanguage } from "../../context/LanguageContext";

interface P2PMarketListPanelProps {
  selectedMarket: MarketItem | null;
  setSelectedMarket: (m: MarketItem) => void;
  marketData: MarketItem[];
  loading: boolean;
  darkMode: boolean;
  scopeFilter: MarketScope;
  setScopeFilter: (s: MarketScope) => void;
}

const ITEMS_PER_PAGE = 6;

const P2PMarketListPanel: React.FC<P2PMarketListPanelProps> = ({
  selectedMarket,
  setSelectedMarket,
  marketData,
  loading,
  darkMode,
  scopeFilter,
  setScopeFilter,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const { isFavorite, toggleFavorite, sortByFavorites } = useMarketFavorites();

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);

  const scopedData = useMemo(() => {
    if (scopeFilter === "physical") {
      return marketData.filter((m) => m.is_physical_eligible);
    }
    return marketData;
  }, [marketData, scopeFilter]);

  const scopedFavCount = useMemo(
    () => scopedData.filter((m) => isFavorite(m.symbol)).length,
    [scopedData, isFavorite]
  );

  const categories = useMemo(() => {
    const set = new Set<string>(["All", "__FAVORITES__"]);
    for (const item of scopedData) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set);
  }, [scopedData]);

  const filtered = useMemo(() => {
    let result = scopedData;
    if (categoryFilter === "__FAVORITES__") {
      result = result.filter((item) => isFavorite(item.symbol));
    } else if (categoryFilter !== "All") {
      result = result.filter((item) => item.category === categoryFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter((item) =>
        `${item.name || ""} ${item.symbol || ""} ${item.category || ""} ${item.basin_hub || ""}`
          .toLowerCase()
          .includes(q)
      );
    }
    return sortByFavorites(result);
  }, [scopedData, categoryFilter, search, isFavorite, sortByFavorites]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedData = filtered.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [categoryFilter, search, scopeFilter]);

  return (
    <div className={`flex flex-col h-full min-h-0 p-4 transition-colors ${darkMode ? "bg-[#080d16]" : "bg-white"}`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h2
          className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
            darkMode ? "text-white" : "text-slate-900"
          }`}
        >
          <BarChart2 size={14} className="text-red-500" />
          <span>{isEn ? "HSO Market" : "Nuestro Market"}</span>
        </h2>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
            darkMode
              ? "bg-slate-800/80 text-slate-300 border-slate-700/60"
              : "bg-slate-100 text-slate-600 border-slate-200"
          }`}
        >
          {filtered.length} {isEn ? "assets" : "activos"}
        </span>
      </div>

      {/* Physical vs Digital Scope Tabs (100% FuelTrack — Zero Legacy Sources) */}
      <div
        className={`grid grid-cols-2 p-1 rounded-xl border mb-2.5 text-[11px] font-bold ${
          darkMode ? "bg-slate-900/80 border-slate-800" : "bg-slate-100 border-slate-200"
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setScopeFilter("physical");
            setCategoryFilter("All");
          }}
          className={`py-1.5 rounded-lg transition-all cursor-pointer ${
            scopeFilter === "physical"
              ? "bg-emerald-600 text-white shadow-xs"
              : darkMode
              ? "text-slate-400 hover:text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {isEn ? "Physical" : "Físico"} ({marketData.filter((m) => m.is_physical_eligible).length})
        </button>
        <button
          type="button"
          onClick={() => {
            setScopeFilter("all");
            setCategoryFilter("All");
          }}
          className={`py-1.5 rounded-lg transition-all cursor-pointer ${
            scopeFilter === "all"
              ? "bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-xs"
              : darkMode
              ? "text-slate-400 hover:text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Digital ({marketData.length})
        </button>
      </div>

      {/* FuelTrack Categories */}
      <div className="flex gap-1 overflow-x-auto pb-1 mb-2.5 pagination-thin-scroll">
        {categories.map((cat) => {
          const isActive = categoryFilter === cat;
          const isFavTab = cat === "__FAVORITES__";
          const displayLabel = isFavTab
            ? `${isEn ? "Favorites" : "Favoritos"} (${scopedFavCount})`
            : cat === "All"
            ? isEn
              ? "All"
              : "Todos"
            : cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`text-[10px] px-2.5 py-1 font-bold rounded-full whitespace-nowrap transition-all cursor-pointer inline-flex items-center gap-1 ${
                isActive
                  ? isFavTab
                    ? "bg-amber-500 text-slate-950 shadow-xs"
                    : "bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-xs"
                  : isFavTab
                  ? darkMode
                    ? "bg-amber-500/10 border border-amber-500/35 text-amber-300 hover:bg-amber-500/20"
                    : "bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100"
                  : darkMode
                  ? "bg-slate-900/80 border border-slate-800 text-slate-400 hover:text-white"
                  : "bg-slate-100 border border-slate-200 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {isFavTab && <Star size={10} className="fill-current shrink-0" />}
              <span>{displayLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Search */}
      <div className="relative mb-2.5">
        <Search
          size={13}
          className={`absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
            darkMode ? "text-slate-500" : "text-slate-400"
          }`}
        />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={isEn ? "Search ticker or commodity..." : "Buscar ticker o commodity..."}
          className={`w-full pl-8 pr-7 py-1.5 text-xs rounded-xl border font-medium outline-none transition-all ${
            darkMode
              ? "bg-[#0b101b] border-slate-700/80 text-white placeholder-slate-500 focus:border-red-500"
              : "bg-slate-50 border-slate-200 text-slate-800 placeholder-slate-400 focus:border-red-500 focus:bg-white"
          }`}
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            aria-label={isEn ? "Clear search" : "Limpiar"}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 cursor-pointer"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {/* Top Pagination Bar (Clear of bottom-right floating action buttons at any resolution) */}
      {totalPages > 1 && (
        <div
          className={`flex items-center justify-between px-2 py-1.5 mb-2.5 rounded-xl border text-xs shrink-0 ${
            darkMode
              ? "bg-[#0b101b] border-slate-800 text-slate-300"
              : "bg-slate-50/90 border-slate-200 text-slate-600"
          }`}
        >
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            aria-label={isEn ? "Previous page" : "Página anterior"}
            className="p-1.5 rounded-lg border border-current/15 hover:bg-red-500/10 disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="font-mono font-bold tabular-nums">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            aria-label={isEn ? "Next page" : "Página siguiente"}
            className="p-1.5 rounded-lg border border-current/15 hover:bg-red-500/10 disabled:opacity-35 cursor-pointer"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      )}

      {/* Commodity Cards */}
      <div className="flex flex-col gap-2 flex-1 min-h-0 overflow-y-auto pr-0.5 pb-4 pagination-thin-scroll">
        {loading ? (
          <div className={`text-xs text-center py-12 ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
            {isEn ? "Loading Market Price feeds..." : "Cargando Market Price..."}
          </div>
        ) : paginatedData.length === 0 ? (
          <div className={`text-xs text-center py-12 ${darkMode ? "text-slate-400" : "text-slate-500"}`}>
            {isEn ? "No matching markets found." : "No se encontraron mercados."}
          </div>
        ) : (
          paginatedData.map((item) => {
            const isUp = (item.change_pct ?? 0) >= 0;
            const isSelected = selectedMarket?.symbol === item.symbol;
            const fav = isFavorite(item.symbol);

            return (
              <div
                key={item.symbol}
                onClick={() => setSelectedMarket(item)}
                className={`flex flex-col p-2.5 rounded-xl cursor-pointer select-none transition-all duration-150 border ${
                  isSelected
                    ? darkMode
                      ? "bg-gradient-to-r from-red-950/40 via-slate-900/90 to-slate-900/80 border-red-500/60 ring-1 ring-red-500/30"
                      : "bg-gradient-to-r from-red-50 to-white border-red-500/60 shadow-sm ring-1 ring-red-400/30"
                    : fav
                    ? darkMode
                      ? "bg-[#0d1422] border-amber-500/40 hover:border-amber-400/70"
                      : "bg-amber-50/35 border-amber-300/70 hover:border-amber-400 shadow-xs"
                    : darkMode
                    ? "bg-[#0b101b] border-slate-800/80 hover:border-slate-700 hover:bg-slate-900/70"
                    : "bg-white border-slate-200 hover:border-slate-300 shadow-xs"
                }`}
              >
                <div className="flex justify-between items-start mb-1 gap-1.5">
                  <div className="flex items-center gap-1 flex-1 min-w-0">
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
                        size={14}
                        className={
                          fav
                            ? "fill-amber-400 text-amber-500"
                            : darkMode
                            ? "text-slate-500 hover:text-amber-400"
                            : "text-slate-300 hover:text-amber-500"
                        }
                      />
                    </button>
                    <span className={`text-xs font-bold truncate ${darkMode ? "text-white" : "text-slate-900"}`} title={item.name}>
                      {item.name}
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 border tabular-nums ${
                      isUp
                        ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                        : "bg-rose-500/10 text-rose-500 border-rose-500/20"
                    }`}
                  >
                    {formatChangePct(item.change_pct)}
                  </span>
                </div>
                <div className="flex justify-between items-center pl-4 mt-0.5">
                  <span className={`text-xs font-mono font-black tabular-nums ${darkMode ? "text-white" : "text-slate-900"}`}>
                    {formatMarketPrice(item.price, item.unit)}
                  </span>
                  <span
                    className={`text-[9px] font-mono px-1.5 py-0.5 rounded font-bold uppercase tracking-wider truncate max-w-[52%] ${
                      darkMode ? "bg-slate-800 text-slate-300" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {item.symbol}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default P2PMarketListPanel;
