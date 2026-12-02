import { httpClient } from "./httpClient";

export type MarketScope = "physical" | "all";
export type ChartTimeframe = "1W" | "1M" | "3M" | "1Y" | "ALL";
export type SourceStatus = "LIVE" | "STALE" | "SOURCE_UNAVAILABLE";
export type CacheStatus = "HIT" | "STALE" | "MISS";

export interface MarketItem {
  symbol: string;
  name: string;
  price: number;
  unit: string;
  change_pct: number | null;
  direction: "up" | "down" | "flat";
  category: string;
  source: string;
  is_physical_eligible: boolean;
  physical_group: string | null;
  delivery_mode: "PHYSICAL_ELIGIBLE" | "MARKET_REFERENCE";
  api_gravity: number | null;
  sulfur_pct: number | null;
  basin_hub: string | null;
  country: string | null;
  source_timestamp: string;
  source_url: string;
  integrity_hash: string;
}

export interface MarketCounts {
  all: number;
  physical: number;
  filtered: number;
  crude_oil: number;
  natural_gas: number;
  refined_fuels: number;
}

export interface MarketOverviewResponse {
  source_status: SourceStatus;
  cache_status: CacheStatus;
  as_of_utc: string;
  scope: MarketScope;
  counts: MarketCounts;
  categories: string[];
  sources: string[];
  benchmarks: MarketItem[];
  items: MarketItem[];
}

export interface OhlcvPoint {
  time: number;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OhlcvResponse {
  symbol: string;
  timeframe: ChartTimeframe | string;
  source_status: SourceStatus;
  cache_status: CacheStatus;
  as_of_utc: string;
  latest_price: number | null;
  change_pct: number | null;
  source_url: string;
  integrity_hash: string;
  points: OhlcvPoint[];
}

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  body: string;
  url: string;
  publisher: string;
  thumbnail_url: string | null;
  category: string;
  published_at: string;
  source_timestamp: string;
  source_url: string;
  integrity_hash: string;
}

export interface NewsResponse {
  source_status: SourceStatus;
  cache_status: CacheStatus;
  as_of_utc: string;
  total: number;
  categories: string[];
  items: NewsItem[];
}

export interface PipelineHealthResponse {
  configured: boolean;
  upstream_host: string;
  circuit_state: string;
  source_status: SourceStatus;
  all_markets_count: number;
  physical_markets_count: number;
  cache_stats: {
    cache_hits: number;
    stale_hits: number;
    coalesced_hits: number;
    upstream_calls: number;
    upstream_errors: number;
    entries_count: number;
  };
}

export async function fetchMarketsOverview(params: {
  scope?: MarketScope;
  category?: string | null;
  source?: string | null;
  search?: string | null;
  limit?: number;
} = {}): Promise<MarketOverviewResponse> {
  const query: Record<string, string | number> = {
    scope: params.scope ?? "physical",
    limit: params.limit ?? 250,
  };
  if (params.category && params.category !== "All") {
    query.category = params.category;
  }
  if (params.source && params.source !== "All") {
    query.source = params.source;
  }
  if (params.search && params.search.trim()) {
    query.search = params.search.trim();
  }
  const resp = await httpClient.get<MarketOverviewResponse>("/markets/overview", { params: query });
  return resp.data;
}

export async function fetchMarketOhlcv(
  symbol: string,
  timeframe: ChartTimeframe = "1M",
  signal?: AbortSignal
): Promise<OhlcvResponse> {
  const resp = await httpClient.get<OhlcvResponse>("/markets/ohlcv", {
    params: { symbol, timeframe },
    signal,
  });
  return resp.data;
}

export function formatChangePct(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return `${val >= 0 ? "+" : ""}${val.toFixed(2)}%`;
}

export async function fetchMarketNews(params: {
  limit?: number;
  category?: string | null;
  search?: string | null;
} = {}): Promise<NewsResponse> {
  const query: Record<string, string | number> = {
    limit: params.limit ?? 30,
  };
  if (params.category && params.category !== "All") {
    query.category = params.category;
  }
  if (params.search && params.search.trim()) {
    query.search = params.search.trim();
  }
  const resp = await httpClient.get<NewsResponse>("/news", { params: query });
  return resp.data;
}

export async function fetchMarketHealth(): Promise<PipelineHealthResponse> {
  const resp = await httpClient.get<PipelineHealthResponse>("/markets/health");
  return resp.data;
}

export function formatMarketPrice(price: number | null | undefined, unit?: string): string {
  if (price === null || price === undefined || Number.isNaN(price)) return "—";
  const abs = Math.abs(price);
  const decimals = abs >= 100 ? 2 : abs >= 10 ? 2 : 3;
  const formatted = price.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return unit && unit.includes("USD") ? `$${formatted}` : `$${formatted}`;
}
