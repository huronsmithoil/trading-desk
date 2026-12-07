import React, { useEffect, useState } from "react";
import { useTheme } from "../../context/ThemeContext";
import { MarketItem, MarketScope } from "../../services/marketApi";
import { useMarketFavorites } from "../../hooks/useMarketFavorites";
import P2PUserPanel from "./P2PUserPanel";
import P2PBoardPanel from "./P2PBoardPanel";
import P2PMarketListPanel from "./P2PMarketListPanel";

interface P2PVisualPanelProps {
  markets: MarketItem[];
  loading: boolean;
}

const P2PVisualPanel: React.FC<P2PVisualPanelProps> = ({ markets, loading }) => {
  const { darkMode } = useTheme();
  const { sortByFavorites } = useMarketFavorites();
  const [scopeFilter, setScopeFilter] = useState<MarketScope>("physical");
  const [selectedMarket, setSelectedMarket] = useState<MarketItem | null>(null);
  const [showMarkets, setShowMarkets] = useState(true);

  useEffect(() => {
    if (!markets.length) return;
    setSelectedMarket((prev) => {
      if (prev) {
        const refreshed = markets.find((m) => m.symbol === prev.symbol);
        if (refreshed) return refreshed;
      }
      const prioritized = sortByFavorites(markets);
      return (
        prioritized.find((m) => m.symbol && prioritized[0]?.symbol === m.symbol) ||
        prioritized.find((m) => m.is_physical_eligible) ||
        prioritized[0]
      );
    });
  }, [markets, sortByFavorites]);

  return (
    <div
      className={`w-full flex flex-col lg:flex-row lg:h-[78vh] lg:min-h-[520px] lg:max-h-[82vh] rounded-2xl border overflow-hidden transition-colors duration-200 ${
        darkMode ? "bg-[#060a12] border-gray-800" : "bg-slate-50/50 border-[#EAECEF] shadow-[0_4px_20px_rgba(13,29,58,0.04)]"
      }`}
    >
      {/* Left Panel: User & Desk Info */}
      <div
        className={`w-full lg:w-[21%] xl:w-[19%] shrink-0 lg:h-full min-h-0 overflow-y-auto border-b lg:border-b-0 lg:border-r ${
          darkMode ? "border-slate-800/80" : "border-slate-200"
        }`}
      >
        <P2PUserPanel darkMode={darkMode} />
      </div>

      {/* Center Panel: P2P Visual Board */}
      <div className="w-full flex-1 min-w-0 lg:h-full min-h-0 overflow-y-auto">
        <P2PBoardPanel
          selectedMarket={selectedMarket}
          darkMode={darkMode}
          showMarkets={showMarkets}
          onToggleMarkets={() => setShowMarkets((v) => !v)}
        />
      </div>

      {/* Right Panel: Live HSO Market List (Physical 92 | Digital 211) */}
      {showMarkets && (
        <div
          className={`w-full lg:w-[25%] xl:w-[23%] shrink-0 lg:h-full min-h-0 flex flex-col overflow-hidden border-t lg:border-t-0 lg:border-l ${
            darkMode ? "border-slate-800/80" : "border-slate-200"
          }`}
        >
          <P2PMarketListPanel
            selectedMarket={selectedMarket}
            setSelectedMarket={setSelectedMarket}
            marketData={markets}
            loading={loading}
            darkMode={darkMode}
            scopeFilter={scopeFilter}
            setScopeFilter={setScopeFilter}
          />
        </div>
      )}
    </div>
  );
};

export default P2PVisualPanel;
