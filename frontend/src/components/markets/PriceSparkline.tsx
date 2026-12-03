import React, { useId, useMemo } from "react";

interface PriceSparklineProps {
  points?: number[] | null;
  width?: number;
  height?: number;
  strokeColor?: string;
  showArea?: boolean;
  className?: string;
}

/**
 * Renders an exact linear SVG mini-chart fed exclusively from real FuelTrack 1M closes
 * so its peaks, troughs, and direction correlate 1:1 with the main TradingView Línea chart.
 * Returns a neutral flat hairline when historical points are unavailable (zero synthetic data).
 */
const PriceSparkline: React.FC<PriceSparklineProps> = ({
  points,
  width = 86,
  height = 30,
  strokeColor,
  showArea = false,
  className = "",
}) => {
  const gradId = useId().replace(/:/g, "");

  const pathData = useMemo(() => {
    const clean = (points || []).filter((n) => typeof n === "number" && Number.isFinite(n));
    if (clean.length < 2) {
      return null;
    }

    const min = Math.min(...clean);
    const max = Math.max(...clean);
    const span = max - min || Math.max(0.01, Math.abs(clean[0]) * 0.01);
    const padY = 3;
    const padX = 2;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const coords = clean.map((val, idx) => {
      const x = padX + (idx / (clean.length - 1)) * innerW;
      const y = padY + innerH - ((val - min) / span) * innerH;
      return { x, y };
    });

    // Exact linear polyline matching TradingView's 1M Línea geometry 1:1 (no smoothing distortion)
    const d = coords
      .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
      .join(" ");
    const last = coords[coords.length - 1];

    const area = `${d} L ${last.x.toFixed(2)} ${(height - 1).toFixed(2)} L ${coords[0].x.toFixed(2)} ${(height - 1).toFixed(2)} Z`;
    const isUp = clean[clean.length - 1] >= clean[0];

    return { d, area, isUp };
  }, [points, width, height]);

  if (!pathData) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className={`shrink-0 ${className}`}
        aria-hidden="true"
      >
        <line
          x1="4"
          y1={height / 2}
          x2={width - 4}
          y2={height / 2}
          stroke="#94A3B8"
          strokeOpacity="0.45"
          strokeWidth="1.5"
          strokeDasharray="3 3"
        />
      </svg>
    );
  }

  const color = strokeColor || (pathData.isUp ? "#10B981" : "#EF4444");

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`shrink-0 overflow-visible ${className}`}
      aria-hidden="true"
    >
      {showArea && (
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.22" />
            <stop offset="100%" stopColor={color} stopOpacity="0.0" />
          </linearGradient>
        </defs>
      )}
      {showArea && <path d={pathData.area} fill={`url(#${gradId})`} />}
      <path
        d={pathData.d}
        fill="none"
        stroke={color}
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export default PriceSparkline;
