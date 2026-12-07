import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  IChartApi,
  ISeriesApi,
  LineSeries,
  UTCTimestamp,
  createChart,
} from "lightweight-charts";
import { Activity, BarChart2, Layers, TrendingUp } from "lucide-react";
import { LiveCandleTick, OhlcvPoint, Sox404Reference, formatMarketPrice } from "../../services/marketApi";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";

export type ChartViewMode = "candles" | "line";
export type ChartZoomWindow = "1W" | "1M" | "3M" | "6M" | "1Y" | "ALL";

interface InteractivePriceChartProps {
  points: OhlcvPoint[];
  loading: boolean;
  symbol?: string;
  timeframe?: string;
  visibleWindow?: ChartZoomWindow;
  height?: number;
  heightClassName?: string;
  unit?: string;
  accentPositive?: boolean;
  emptyLabel?: string;
  sox404?: Sox404Reference | null;
  liveTick?: LiveCandleTick | null;
  defaultViewMode?: ChartViewMode;
}

const ZOOM_DAYS: Record<Exclude<ChartZoomWindow, "ALL">, number> = {
  "1W": 7,
  "1M": 30,
  "3M": 90,
  "6M": 180,
  "1Y": 365,
};

function applyChartZoomWindow(chart: IChartApi, pts: OhlcvPoint[], win: ChartZoomWindow) {
  if (!pts.length) return;
  if (win === "ALL" || pts.length <= 2) {
    chart.timeScale().fitContent();
    return;
  }
  const days = ZOOM_DAYS[win] ?? 30;
  const lastTime = pts[pts.length - 1].time;
  const cutoff = lastTime - days * 86400;
  const firstTime = pts[0].time;
  if (cutoff <= firstTime) {
    chart.timeScale().fitContent();
    return;
  }
  const inWindow = pts.filter((p) => p.time >= cutoff).length;
  try {
    if (inWindow >= 4) {
      chart.timeScale().setVisibleRange({
        from: cutoff as UTCTimestamp,
        to: lastTime as UTCTimestamp,
      });
    } else {
      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, pts.length - Math.max(12, Math.min(30, pts.length))),
        to: pts.length + 1,
      });
    }
  } catch {
    chart.timeScale().fitContent();
  }
}

function calcSmaSeries(pts: OhlcvPoint[], period: number): Array<{ time: UTCTimestamp; value: number }> {
  const out: Array<{ time: UTCTimestamp; value: number }> = [];
  if (pts.length < 2) return out;
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    sum += pts[i].close;
    if (i >= period) {
      sum -= pts[i - period].close;
    }
    if (i >= period - 1) {
      out.push({ time: pts[i].time as UTCTimestamp, value: Number((sum / period).toFixed(6)) });
    }
  }
  return out;
}

function calcEmaSeries(pts: OhlcvPoint[], period: number): Array<{ time: UTCTimestamp; value: number }> {
  const out: Array<{ time: UTCTimestamp; value: number }> = [];
  if (pts.length < 2) return out;
  const k = 2 / (period + 1);
  let ema = pts[0].close;
  for (let i = 0; i < pts.length; i += 1) {
    ema = i === 0 ? pts[0].close : pts[i].close * k + ema * (1 - k);
    out.push({ time: pts[i].time as UTCTimestamp, value: Number(ema.toFixed(6)) });
  }
  return out;
}

const InteractivePriceChart: React.FC<InteractivePriceChartProps> = ({
  points,
  loading,
  symbol,
  timeframe = "ALL",
  visibleWindow = "1M",
  height,
  heightClassName = "h-[46vh] min-h-[300px] max-h-[520px]",
  unit = "USD/bbl",
  accentPositive = true,
  emptyLabel,
  sox404 = null,
  liveTick = null,
  defaultViewMode = "candles",
}) => {
  const { darkMode } = useTheme();
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const resolvedEmptyLabel =
    emptyLabel ||
    (isEn ? "No history available on FuelTrack for this asset" : "Sin historial disponible en FuelTrack para este activo");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  const [viewMode, setViewMode] = useState<ChartViewMode>(defaultViewMode);
  const [showEma, setShowEma] = useState(true);
  const [showSma, setShowSma] = useState(false);
  const [showVol, setShowVol] = useState(true);
  const [hoverCandle, setHoverCandle] = useState<OhlcvPoint | null>(null);

  const basePoints = useMemo(() => {
    const dedup = new Map<number, OhlcvPoint>();
    for (const p of points) {
      dedup.set(p.time, p);
    }
    return Array.from(dedup.values()).sort((a, b) => a.time - b.time);
  }, [points]);

  const basePointsRef = useRef<OhlcvPoint[]>(basePoints);
  basePointsRef.current = basePoints;
  const visibleWindowRef = useRef<ChartZoomWindow>(visibleWindow);
  visibleWindowRef.current = visibleWindow;

  // Initialize & populate TradingView Lightweight Charts canvas with authentic historical OHLC
  useEffect(() => {
    const el = containerRef.current;
    if (!el || loading || basePoints.length === 0) {
      return;
    }

    const bg = darkMode ? "#0F172A" : "#FFFFFF";
    const text = darkMode ? "#94A3B8" : "#646E82";
    const grid = darkMode ? "rgba(51, 65, 85, 0.45)" : "rgba(226, 232, 240, 0.85)";
    const border = darkMode ? "#334155" : "#EAECEF";
    const isUpSeries =
      basePoints.length >= 2
        ? basePoints[basePoints.length - 1].close >= basePoints[0].close
        : accentPositive;
    const areaColor = isUpSeries ? "#10B981" : "#DC2626";

    const chart = createChart(el, {
      width: el.clientWidth || 720,
      height: height || el.clientHeight || 340,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: text,
        fontSize: 11,
      },
      grid: {
        vertLines: { color: grid },
        horzLines: { color: grid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: border,
        scaleMargins: { top: 0.08, bottom: showVol ? 0.2 : 0.06 },
      },
      timeScale: {
        borderColor: border,
        timeVisible: false,
        secondsVisible: false,
      },
      localization: {
        priceFormatter: (p: number) => formatMarketPrice(p, unit),
      },
    });
    chartRef.current = chart;

    if (viewMode === "candles") {
      const candleSeries = chart.addSeries(CandlestickSeries, {
        upColor: "#10B981",
        downColor: "#EF4444",
        borderUpColor: "#10B981",
        borderDownColor: "#EF4444",
        wickUpColor: "#10B981",
        wickDownColor: "#EF4444",
      });
      candleSeries.setData(
        basePoints.map((p) => ({
          time: p.time as UTCTimestamp,
          open: p.open,
          high: p.high,
          low: p.low,
          close: p.close,
        }))
      );
      mainSeriesRef.current = candleSeries;
    } else {
      const areaSeries = chart.addSeries(AreaSeries, {
        lineColor: areaColor,
        topColor: isUpSeries ? "rgba(16, 185, 129, 0.28)" : "rgba(220, 38, 38, 0.25)",
        bottomColor: isUpSeries ? "rgba(16, 185, 129, 0.02)" : "rgba(220, 38, 38, 0.01)",
        lineWidth: 2,
      });
      areaSeries.setData(
        basePoints.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.close,
        }))
      );
      mainSeriesRef.current = areaSeries;
    }

    if (showEma) {
      const ema9 = chart.addSeries(LineSeries, {
        color: "#F59E0B",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      ema9.setData(calcEmaSeries(basePoints, 9));

      const ema21 = chart.addSeries(LineSeries, {
        color: "#06B6D4",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      ema21.setData(calcEmaSeries(basePoints, 21));
    }

    if (showSma && basePoints.length >= 20) {
      const sma20 = chart.addSeries(LineSeries, {
        color: "#8B5CF6",
        lineWidth: 2,
        lineStyle: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      sma20.setData(calcSmaSeries(basePoints, 20));
    }

    if (showVol) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "vol",
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart.priceScale("vol").applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volSeries.setData(
        basePoints.map((p) => ({
          time: p.time as UTCTimestamp,
          value: Math.max(0, p.volume || 0),
          color: p.close >= p.open ? "rgba(16, 185, 129, 0.35)" : "rgba(239, 68, 68, 0.35)",
        }))
      );
      volSeriesRef.current = volSeries;
    } else {
      volSeriesRef.current = null;
    }

    applyChartZoomWindow(chart, basePoints, visibleWindowRef.current);

    const pointMap = new Map<number, OhlcvPoint>();
    for (const p of basePoints) pointMap.set(p.time, p);

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== "number") {
        setHoverCandle(null);
        return;
      }
      const match = pointMap.get(param.time);
      setHoverCandle(match || null);
    });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        const h = Math.floor(entry.contentRect.height);
        if (w > 0 && h > 0 && chartRef.current) {
          chartRef.current.applyOptions({ width: w, height: h });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      mainSeriesRef.current = null;
      volSeriesRef.current = null;
      chart.remove();
      chartRef.current = null;
    };
  }, [basePoints, loading, darkMode, unit, viewMode, showEma, showSma, showVol, accentPositive]);

  // Smoothly update zoom window (default 1M over ALL data) without recreating canvas
  useEffect(() => {
    if (!chartRef.current || !basePointsRef.current.length || loading) return;
    applyChartZoomWindow(chartRef.current, basePointsRef.current, visibleWindow);
  }, [visibleWindow, symbol, loading]);

  // Smooth real-time update() on live SSE ticks without recreating canvas
  useEffect(() => {
    const bar = liveTick?.last_candle;
    const series = mainSeriesRef.current;
    if (!bar || !series || !basePoints.length) return;
    if (liveTick.symbol.toUpperCase() !== (symbol || "").toUpperCase()) return;

    const lastBaseTime = basePoints[basePoints.length - 1].time;
    if (bar.time < lastBaseTime) return;

    try {
      if (viewMode === "candles") {
        (series as ISeriesApi<"Candlestick">).update({
          time: bar.time as UTCTimestamp,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
        });
      } else {
        (series as ISeriesApi<"Area">).update({
          time: bar.time as UTCTimestamp,
          value: bar.close,
        });
      }
      if (volSeriesRef.current) {
        volSeriesRef.current.update({
          time: bar.time as UTCTimestamp,
          value: Math.max(0, bar.volume || 0),
          color: bar.close >= bar.open ? "rgba(16, 185, 129, 0.35)" : "rgba(239, 68, 68, 0.35)",
        });
      }
    } catch {
      // ignore out-of-order SSE update during asset switch
    }
  }, [liveTick, symbol, viewMode, basePoints]);

  const activeBar = liveTick?.last_candle || basePoints[basePoints.length - 1] || null;
  const shownBar = hoverCandle || activeBar;
  const liveSox = liveTick?.sox404 || sox404;

  return (
    <div className="flex flex-col gap-2.5 w-full">
      {/* Control Toolbar: Velas/Línea + EMA/SMA/Vol + Live Historical Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
        <div className="flex flex-wrap items-center gap-2">
          {/* Velas vs Línea Switcher */}
          <div
            className={`inline-flex p-0.5 rounded-xl border ${
              darkMode ? "bg-gray-900 border-gray-700" : "bg-slate-100 border-slate-200"
            }`}
          >
            <button
              type="button"
              onClick={() => setViewMode("candles")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                viewMode === "candles"
                  ? "bg-red-600 text-white shadow-2xs"
                  : darkMode
                  ? "text-gray-300 hover:text-white"
                  : "text-[#646E82] hover:text-[#0D1D3A]"
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>{isEn ? "Candles" : "Velas"}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("line")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                viewMode === "line"
                  ? "bg-red-600 text-white shadow-2xs"
                  : darkMode
                  ? "text-gray-300 hover:text-white"
                  : "text-[#646E82] hover:text-[#0D1D3A]"
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{isEn ? "Line" : "Línea"}</span>
            </button>
          </div>

          {/* Indicator Toggles: EMA, SMA, Vol */}
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowEma((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                showEma
                  ? darkMode
                    ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                    : "bg-amber-50 border-amber-300 text-amber-700"
                  : darkMode
                  ? "bg-gray-900 border-gray-700 text-gray-400"
                  : "bg-white border-slate-200 text-slate-500"
              }`}
              title={isEn ? "EMA 9 (Amber) & EMA 21 (Cyan)" : "EMA 9 (Ámbar) & EMA 21 (Cian)"}
            >
              <Activity className="w-3 h-3" />
              <span>EMA</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSma((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                showSma
                  ? darkMode
                    ? "bg-violet-500/15 border-violet-500/40 text-violet-300"
                    : "bg-violet-50 border-violet-300 text-violet-700"
                  : darkMode
                  ? "bg-gray-900 border-gray-700 text-gray-400"
                  : "bg-white border-slate-200 text-slate-500"
              }`}
              title={isEn ? "Simple Moving Average 20 periods" : "Media Móvil Simple 20 períodos"}
            >
              <Layers className="w-3 h-3" />
              <span>SMA</span>
            </button>
            <button
              type="button"
              onClick={() => setShowVol((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                showVol
                  ? darkMode
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                    : "bg-emerald-50 border-emerald-300 text-emerald-700"
                  : darkMode
                  ? "bg-gray-900 border-gray-700 text-gray-400"
                  : "bg-white border-slate-200 text-slate-500"
              }`}
            >
              Vol
            </button>
          </div>
        </div>

        {/* Live Bid/Ask SOX 404 & Authentic History Badge */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {liveSox?.fueltrack_bid_price && liveSox?.fueltrack_ask_price && (
            <span
              className={`px-2.5 py-1 rounded-lg border font-mono tabular-nums ${
                darkMode ? "bg-gray-900 border-gray-700 text-gray-300" : "bg-slate-50 border-[#EAECEF] text-[#0D1D3A]"
              }`}
            >
              Bid <strong className="text-red-500">{formatMarketPrice(liveSox.fueltrack_bid_price, unit)}</strong> &bull; Ask{" "}
              <strong className="text-emerald-500">{formatMarketPrice(liveSox.fueltrack_ask_price, unit)}</strong>
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold tabular-nums ${
              darkMode ? "bg-emerald-500/15 text-emerald-300" : "bg-emerald-50 text-emerald-700"
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>
              {isEn ? "Full History" : "Histórico Completo"} ({timeframe}) &bull; Zoom {visibleWindow}
            </span>
          </span>
        </div>
      </div>

      {/* OHLCV Live Readout Bar */}
      {shownBar && !loading && (
        <div className={`flex flex-wrap items-center gap-3 text-[11px] tabular-nums ${darkMode ? "text-gray-300" : "text-[#646E82]"}`}>
          <span className="font-mono font-semibold">{shownBar.date}</span>
          <span>O: <strong className={darkMode ? "text-white" : "text-[#0D1D3A]"}>{formatMarketPrice(shownBar.open, unit)}</strong></span>
          <span>H: <strong className="text-emerald-500">{formatMarketPrice(shownBar.high, unit)}</strong></span>
          <span>L: <strong className="text-red-500">{formatMarketPrice(shownBar.low, unit)}</strong></span>
          <span>C: <strong className={darkMode ? "text-white" : "text-[#0D1D3A]"}>{formatMarketPrice(shownBar.close, unit)}</strong></span>
          {showEma && (
            <span className="text-[10px] opacity-80">
              &bull; <span className="text-amber-500 font-bold">EMA 9</span> / <span className="text-cyan-500 font-bold">EMA 21</span>
            </span>
          )}
        </div>
      )}

      {/* Fluid Percentage Chart Canvas */}
      {loading ? (
        <div
          className={`w-full rounded-xl hso-skeleton ${height ? "" : heightClassName}`}
          style={height ? { height } : undefined}
        />
      ) : basePoints.length === 0 ? (
        <div
          className={`w-full rounded-xl border border-dashed flex flex-col items-center justify-center gap-2 text-center px-4 ${
            height ? "" : heightClassName
          } ${
            darkMode ? "border-gray-700 bg-gray-900/40 text-gray-400" : "border-slate-200 bg-slate-50/70 text-[#646E82]"
          }`}
          style={height ? { height } : undefined}
        >
          <Activity className="w-5 h-5 opacity-60" />
          <span className="text-xs font-medium">{resolvedEmptyLabel}</span>
        </div>
      ) : (
        <div
          ref={containerRef}
          className={`w-full rounded-xl overflow-hidden border ${height ? "" : heightClassName} ${
            darkMode ? "border-gray-700/80 bg-[#0F172A]" : "border-[#EAECEF] bg-white"
          }`}
          style={height ? { height } : undefined}
        />
      )}
    </div>
  );
};

export default InteractivePriceChart;
