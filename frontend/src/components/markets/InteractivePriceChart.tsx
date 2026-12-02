import React, { useEffect, useId, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Activity } from "lucide-react";
import { OhlcvPoint, formatMarketPrice } from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";

interface InteractivePriceChartProps {
  points: OhlcvPoint[];
  loading: boolean;
  symbol?: string;
  height?: number;
  unit?: string;
  accentPositive?: boolean;
  emptyLabel?: string;
}

const PAD_LEFT = 54;
const PAD_RIGHT = 14;
const PAD_TOP = 16;
const PAD_BOTTOM = 26;
const VIEW_W = 720;

const InteractivePriceChart: React.FC<InteractivePriceChartProps> = ({
  points,
  loading,
  symbol,
  height = 240,
  unit = "USD/bbl",
  accentPositive = true,
  emptyLabel = "Sin historial disponible en FuelTrack para este activo",
}) => {
  const { darkMode } = useTheme();
  const gradId = useId().replace(/:/g, "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    setHoverIdx(null);
  }, [symbol, points]);

  const viewH = Math.max(180, height);
  const plotW = VIEW_W - PAD_LEFT - PAD_RIGHT;
  const plotH = viewH - PAD_TOP - PAD_BOTTOM;

  const computed = useMemo(() => {
    if (!points.length) {
      return null;
    }
    const closes = points.map((p) => p.close);
    let minVal = Math.min(...closes);
    let maxVal = Math.max(...closes);
    if (minVal === maxVal) {
      const pad = Math.max(0.5, Math.abs(minVal) * 0.02);
      minVal -= pad;
      maxVal += pad;
    } else {
      const span = maxVal - minVal;
      minVal -= span * 0.08;
      maxVal += span * 0.08;
    }

    const span = maxVal - minVal || 1;
    const coords = points.map((pt, idx) => {
      const x =
        points.length === 1
          ? PAD_LEFT + plotW / 2
          : PAD_LEFT + (idx / (points.length - 1)) * plotW;
      const y = PAD_TOP + plotH - ((pt.close - minVal) / span) * plotH;
      return { x, y, pt };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(2)} ${c.y.toFixed(2)}`)
      .join(" ");
    const first = coords[0];
    const last = coords[coords.length - 1];
    const baselineY = PAD_TOP + plotH;
    const areaPath = `${linePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;

    const isPositive =
      points.length >= 2 ? points[points.length - 1].close >= points[0].close : accentPositive;

    const midVal = (minVal + maxVal) / 2;
    const xTickIndices =
      points.length <= 5
        ? points.map((_, i) => i)
        : [0, Math.floor(points.length * 0.25), Math.floor(points.length * 0.5), Math.floor(points.length * 0.75), points.length - 1];

    const spanDays =
      points.length >= 2
        ? Math.max(1, (points[points.length - 1].time - points[0].time) / 86400)
        : 1;

    return {
      coords,
      linePath,
      areaPath,
      minVal,
      midVal,
      maxVal,
      isPositive,
      spanDays,
      xTickIndices: Array.from(new Set(xTickIndices)),
    };
  }, [points, plotW, plotH, accentPositive]);

  if (loading) {
    return <div className="w-full rounded-xl hso-skeleton" style={{ height }} />;
  }

  if (!computed) {
    return (
      <div
        className={`w-full rounded-xl border border-dashed flex flex-col items-center justify-center gap-2 text-center px-4 ${
          darkMode ? "border-gray-700 bg-gray-900/40 text-gray-400" : "border-slate-200 bg-slate-50/70 text-[#646E82]"
        }`}
        style={{ height }}
      >
        <Activity className="w-5 h-5 opacity-60" />
        <span className="text-xs font-medium">{emptyLabel}</span>
      </div>
    );
  }

  const strokeColor = computed.isPositive ? "#10B981" : "#dc2626";
  const gridStroke = darkMode ? "#374151" : "#EAECEF";
  const axisText = darkMode ? "#9CA3AF" : "#646E82";
  const activeCoord =
    hoverIdx !== null && computed.coords[hoverIdx]
      ? computed.coords[hoverIdx]
      : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !computed.coords.length) return;
    const relX = ((e.clientX - rect.left) / rect.width) * VIEW_W;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < computed.coords.length; i += 1) {
      const dist = Math.abs(computed.coords[i].x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setHoverIdx(bestIdx);
  };

  return (
    <div className="relative w-full select-none" style={{ height }}>
      <svg
        viewBox={`0 0 ${VIEW_W} ${viewH}`}
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible cursor-crosshair"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
        aria-label="Live FuelTrack Price History Chart"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal Grid Lines + Y-Axis Labels */}
        {[
          { y: PAD_TOP, val: computed.maxVal },
          { y: PAD_TOP + plotH / 2, val: computed.midVal },
          { y: PAD_TOP + plotH, val: computed.minVal },
        ].map((tick, idx) => (
          <g key={idx}>
            <line
              x1={PAD_LEFT}
              y1={tick.y}
              x2={VIEW_W - PAD_RIGHT}
              y2={tick.y}
              stroke={gridStroke}
              strokeDasharray="4 4"
            />
            <text
              x={PAD_LEFT - 8}
              y={tick.y + 3}
              textAnchor="end"
              fill={axisText}
              fontSize="10"
              className="tabular-nums"
            >
              {formatMarketPrice(tick.val, unit)}
            </text>
          </g>
        ))}

        {/* Area & Price Path */}
        <path d={computed.areaPath} fill={`url(#${gradId})`} />
        <motion.path
          key={`${symbol || "chart"}-${points.length}-${points[0]?.time || 0}`}
          d={computed.linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0.25, opacity: 0.7 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.32, ease: "easeOut" }}
        />

        {/* X-Axis Dates */}
        {computed.xTickIndices.map((idx) => {
          const c = computed.coords[idx];
          if (!c) return null;
          const label =
            computed.spanDays > 1825
              ? c.pt.date.slice(0, 4)
              : computed.spanDays > 180
              ? c.pt.date.slice(0, 7)
              : c.pt.date.slice(5);
          return (
            <text
              key={idx}
              x={c.x}
              y={viewH - 6}
              textAnchor={idx === 0 ? "start" : idx === computed.coords.length - 1 ? "end" : "middle"}
              fill={axisText}
              fontSize="10"
              className="tabular-nums"
            >
              {label}
            </text>
          );
        })}

        {/* Hover Crosshair */}
        {activeCoord && (
          <g>
            <line
              x1={activeCoord.x}
              y1={PAD_TOP}
              x2={activeCoord.x}
              y2={PAD_TOP + plotH}
              stroke={darkMode ? "#6B7280" : "#94A3B8"}
              strokeDasharray="3 3"
            />
            <line
              x1={PAD_LEFT}
              y1={activeCoord.y}
              x2={VIEW_W - PAD_RIGHT}
              y2={activeCoord.y}
              stroke={darkMode ? "#4B5563" : "#CBD5E1"}
              strokeDasharray="3 3"
            />
            <circle
              cx={activeCoord.x}
              cy={activeCoord.y}
              r="9"
              fill={strokeColor}
              fillOpacity="0.18"
            />
            <circle
              cx={activeCoord.x}
              cy={activeCoord.y}
              r="5"
              fill={strokeColor}
              stroke={darkMode ? "#111827" : "#FFFFFF"}
              strokeWidth="2"
            />
          </g>
        )}
      </svg>

      {/* Floating Crosshair Tooltip */}
      {activeCoord && (
        <div
          className={`pointer-events-none absolute top-2 right-2 px-3 py-1.5 rounded-lg border text-xs shadow-sm backdrop-blur-xs ${
            darkMode
              ? "bg-gray-900/90 border-gray-700 text-gray-100"
              : "bg-white/95 border-[#EAECEF] text-[#0D1D3A]"
          }`}
        >
          <div className="font-bold tabular-nums">
            {formatMarketPrice(activeCoord.pt.close, unit)}{" "}
            <span className={`font-normal text-[10px] ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
              {unit}
            </span>
          </div>
          {activeCoord.pt.high !== activeCoord.pt.low && (
            <div className={`text-[10px] tabular-nums ${darkMode ? "text-gray-300" : "text-slate-600"}`}>
              H: {formatMarketPrice(activeCoord.pt.high, unit)} &bull; L: {formatMarketPrice(activeCoord.pt.low, unit)}
            </div>
          )}
          <div className={`text-[10px] tabular-nums ${darkMode ? "text-gray-400" : "text-[#646E82]"}`}>
            {activeCoord.pt.date}
          </div>
        </div>
      )}
    </div>
  );
};

export default InteractivePriceChart;
