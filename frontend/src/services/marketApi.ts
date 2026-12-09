import { httpClient } from "./httpClient";

export type MarketScope = "physical" | "all";
export type ChartTimeframe = "1W" | "1M" | "3M" | "6M" | "1Y" | "ALL";
export type SourceStatus = "LIVE" | "STALE" | "SOURCE_UNAVAILABLE";
export type CacheStatus = "HIT" | "STALE" | "MISS";

export interface Sox404Reference {
  official_gov_benchmark?: number;
  fueltrack_dynamic_price?: number;
  FuelTrack_Price?: number;
  fueltrack_bid_price?: number;
  fueltrack_ask_price?: number;
  probable_price_equilibrium?: number;
  probable_low_band?: number;
  probable_high_band?: number;
  glide_convergence_pct?: number;
  quarantined_gov_shock?: boolean;
  quality_gate_status?: string;
}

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
  sparkline?: number[];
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
  candle_interval_seconds?: number | null;
  sox404?: Sox404Reference | null;
  anti_manipulation?: Record<string, number> | null;
  points: OhlcvPoint[];
}

export interface LiveCandleTick {
  symbol: string;
  timeframe: string;
  source_status: SourceStatus;
  as_of_utc: string;
  latest_price: number | null;
  change_pct: number | null;
  candle_interval_seconds: number;
  next_close_in_seconds: number;
  sox404?: Sox404Reference | null;
  last_candle?: OhlcvPoint | null;
}

export type QuoteIncoterm = "EXW" | "FCA" | "FOB" | "CFR" | "CIF" | "DAP" | "DDP";

export interface QuotePreviewPayload {
  symbol: string;
  market_mode: "physical" | "digital";
  side: "buy" | "sell";
  quantity: number;
  incoterm?: QuoteIncoterm;
}

export interface QuotePreviewResponse {
  symbol: string;
  asset_name: string;
  category: string;
  market_mode: "physical" | "digital";
  side: "buy" | "sell";
  quantity: number;
  unit: string;
  incoterm: string | null;
  is_physical_eligible: boolean;
  api_gravity: number | null;
  sulfur_pct: number | null;
  basin_hub: string | null;
  official_gov_benchmark: number;
  fueltrack_dynamic_price: number;
  bid_price: number;
  ask_price: number;
  executed_unit_price: number;
  spread_bps: number;
  total_notional_usd: number;
  source: string;
  source_status: string;
  source_timestamp: string;
  valid_until_utc: string;
  integrity_hash: string;
}

export type ShippingTransportMode = "AUTO" | "PIPELINE" | "MARITIME" | "BARGE" | "RAIL" | "TRUCK";

export interface ShippingDestination {
  key: string;
  name: string;
  country: string;
  region: string;
}

export interface ShippingEstimatePayload {
  symbol: string;
  quantity: number;
  incoterm: QuoteIncoterm;
  transport_mode: ShippingTransportMode;
  destination_key: string;
}

export interface ShippingEstimateResponse {
  symbol: string;
  asset_name: string;
  category: string;
  quantity: number;
  unit: string;
  incoterm: string;
  transport_mode: string;
  origin_hub: string;
  destination_key: string;
  destination_name: string;
  route_distance_miles: number | null;
  transit_time_estimated: string;
  api_gravity: number | null;
  sulfur_pct: number | null;
  base_commodity_unit_price: number;
  freight_unit_cost: number;
  fuel_surcharge_unit_cost: number;
  terminal_handling_unit_cost: number;
  insurance_and_shrinkage_unit_cost: number;
  regional_tax_unit_cost: number;
  average_estimated_unit_price: number;
  average_estimated_total_usd: number;
  is_average_estimate: boolean;
  disclaimer: string;
  regulatory_basis: string;
  source: string;
  source_status: string;
  source_timestamp: string;
  upstream_quote_hash: string | null;
  integrity_hash: string;
}

export type IncotermRule =
  | "FOB"
  | "FAS"
  | "CFR"
  | "CIF"
  | "EXW"
  | "FCA"
  | "RACK"
  | "CPT"
  | "CIP"
  | "DAP"
  | "DDP";

export type IncotermTransportMode = "auto" | "truck" | "pipeline" | "marine_barge" | "ocean_tanker";
export type IncotermLotTier =
  | "truck_tanker"
  | "jobber_fleet"
  | "pipeline_batch"
  | "barge_convoy"
  | "marine_cargo"
  | "vlcc_cargo";

export interface IncotermMetadataNode {
  id: string;
  name: string;
  country: string;
  region: string;
  lat: number;
  lon: number;
  wharfage_usd_bbl?: number;
}

export interface IncotermOriginFacility {
  id: string;
  name: string;
  state?: string;
  country?: string;
  city?: string;
  facility_type?: string;
  operator?: string;
  capacity_bpd?: number;
  lat?: number;
  lon?: number;
  fob_diff_usd_bbl?: number;
  estimated_freight_bbl?: number;
  modes?: string[];
  supported_incoterms?: string[];
  is_primary_product_origin?: boolean;
}

export interface IncotermFullQuotePayload {
  symbol: string;
  zone_id?: string;
  destination: string;
  dest_lat?: number;
  dest_lon?: number;
  incoterm: IncotermRule;
  transport_mode: IncotermTransportMode;
  lot_tier: IncotermLotTier;
  quantity: number;
  preferred_origin_id?: string | null;
}

export interface IncotermFullQuoteResponse {
  status: string;
  symbol: string;
  unit: string;
  quantity: number;
  average_estimated_unit_price: number;
  average_estimated_unit_bbl: number;
  average_estimated_total_usd: number;
  is_average_estimate: boolean;
  disclaimer: string;
  source_status: string;
  integrity_hash: string;
  quote: {
    quote_id: string;
    timestamp: string;
    commodity_id: string;
    commodity_name: string;
    commodity_category: string;
    origin_refinery_or_basin?: string;
    origin_node_id?: string;
    origin_node_name?: string;
    origin_incoterm_point?: string;
    seller_operators?: string;
    suggested_provider?: string;
    suggested_origin?: string;
    zone_id: string;
    zone_name: string;
    zone_country?: string;
    zone_region?: string;
    distance_km?: number;
    distance_nm?: number;
    incoterm: string;
    audit_sha256?: string;
    breakdown: Record<string, number | string>;
    prices: Record<string, number>;
    all_prices?: Record<string, number>;
    live_market?: {
      initial_base_price_usd_bbl?: number;
      current_live_price_usd_bbl?: number;
      delta_usd?: number;
      delta_pct?: number;
      source_feed?: string;
      last_tick_iso?: string;
    };
    quality_and_shrinkage_audit?: {
      batch_number?: string;
      effective_api?: number;
      effective_sulfur?: number;
      assay_source?: string;
      is_assay_override?: boolean;
    };
    destination_valuation?: {
      origin?: { lat?: number; lon?: number; zone_name?: string };
      destination?: { resolved_name?: string; country?: string; region?: string; lat?: number; lon?: number };
      logistics?: {
        transport_mode?: string;
        transport_mode_label?: string;
        geodetic_distance_miles?: number;
        geodetic_distance_km?: number;
        route_distance_miles?: number;
        transit_time_estimated?: string;
        regulatory_basis?: string;
      };
      cost_breakdown_usd_bbl?: Record<string, number>;
      delivered_ex_tax?: Record<string, number>;
      delivered_inc_tax?: Record<string, number>;
      tax_jurisdiction?: { jurisdiction_name?: string; statute?: string };
    };
  };
}

export interface AssayDatasheet {
  commodity_id: string;
  commodity_name: string;
  language?: "es" | "en";
  is_referential?: boolean;
  document_type?: string;
  report_title?: string;
  commodity_class?: "NATURAL_GAS" | "NGL" | "CRUDE_OIL";
  grade_classification?: string;
  batch_number: string;
  refinery_or_terminal: string;
  facility_type?: string;
  operating_company: string;
  laboratory: string;
  sample_date: string;
  source_timestamp?: string;
  live_price?: number;
  unit?: string;
  bulletin_title: string;
  bulletin_source_url?: string;
  regulatory_framework?: string;
  validation_status?: string;
  disclaimer?: string;
  assay_sha256: string;
  summary_kpis?: Array<{
    label: string;
    value: string;
  }>;
  astm_standards: Array<{
    property: string;
    method: string;
    specification: string;
    result: string;
    status: string;
  }>;
  profile_section_title?: string;
  profile_columns?: string[];
  profile_rows?: Array<{
    col1: string;
    col2: string;
    col3: string;
    col4: string;
  }>;
  distillation_cuts: Array<{
    fraction: string;
    temp_range: string;
    yield_vol_pct?: number;
    yield_wt_pct?: number;
  }>;
}

export interface KycSubmitPayload {
  document_type: "dni" | "passport" | "license";
  document_number?: string;
  full_name?: string;
  front_filename: string;
  front_image_base64: string;
  back_filename?: string;
  back_image_base64?: string;
}

export interface KycSubmitResponse {
  ok: boolean;
  submission_id: number;
  kyc_status: string;
  document_type: string;
  front_sha256: string;
  back_sha256?: string | null;
  submitted_at: string;
}

export interface KycStatusResponse {
  kyc_status: string;
  has_submission: boolean;
  document_type?: string | null;
  document_number?: string | null;
  full_name?: string | null;
  front_filename?: string | null;
  back_filename?: string | null;
  front_sha256?: string | null;
  back_sha256?: string | null;
  submitted_at?: string | null;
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
  sparkline?: number[];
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
    limit: params.limit ?? 300,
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

export function openMarketStream(
  symbol: string,
  onTick: (tick: LiveCandleTick) => void,
  onError?: () => void
): () => void {
  if (typeof window === "undefined" || typeof window.EventSource === "undefined") {
    return () => undefined;
  }
  const url = `/api/markets/stream/${encodeURIComponent(symbol)}?timeframe=1M`;
  const es = new window.EventSource(url, { withCredentials: true });
  es.onmessage = (evt) => {
    try {
      const parsed = JSON.parse(evt.data) as LiveCandleTick;
      onTick(parsed);
    } catch {
      // ignore malformed SSE frame
    }
  };
  es.onerror = () => {
    if (onError) onError();
  };
  return () => {
    es.close();
  };
}

export async function previewFuelTrackQuote(payload: QuotePreviewPayload): Promise<QuotePreviewResponse> {
  const resp = await httpClient.post<QuotePreviewResponse>("/quotes/preview", payload);
  return resp.data;
}

export async function fetchShippingDestinations(): Promise<ShippingDestination[]> {
  const resp = await httpClient.get<ShippingDestination[]>("/quotes/shipping-destinations");
  return resp.data;
}

export async function estimateFuelTrackShipping(
  payload: ShippingEstimatePayload
): Promise<ShippingEstimateResponse> {
  const resp = await httpClient.post<ShippingEstimateResponse>("/quotes/shipping-estimate", payload);
  return resp.data;
}

export async function fetchIncotermMetadata(): Promise<IncotermMetadataNode[]> {
  const resp = await httpClient.get<{ status: string; nodes: IncotermMetadataNode[] }>("/quotes/incoterms/metadata");
  return resp.data?.nodes || [];
}

export async function fetchIncotermOrigins(
  symbol: string,
  incoterm?: string
): Promise<IncotermOriginFacility[]> {
  const params: Record<string, string> = { symbol };
  if (incoterm) params.incoterm = incoterm;
  const resp = await httpClient.get<{ status: string; available_origins: IncotermOriginFacility[] }>(
    "/quotes/incoterms/origins",
    { params }
  );
  return resp.data?.available_origins || [];
}

export async function calculateIncotermFullQuote(
  payload: IncotermFullQuotePayload
): Promise<IncotermFullQuoteResponse> {
  const resp = await httpClient.post<IncotermFullQuoteResponse>("/quotes/incoterms/calculate", payload);
  return resp.data;
}

export async function fetchAssayDatasheet(params: {
  symbol: string;
  origin_id?: string | null;
  incoterm?: string;
  lang?: "es" | "en";
}): Promise<AssayDatasheet> {
  const resp = await httpClient.get<{ status: string; datasheet: AssayDatasheet }>("/quotes/incoterms/assay", {
    params,
  });
  return resp.data.datasheet;
}

export function getAssayPdfUrl(params: {
  symbol: string;
  origin_id?: string | null;
  incoterm?: string;
  download?: boolean;
  lang?: "es" | "en";
}): string {
  const search = new URLSearchParams({ symbol: params.symbol });
  if (params.origin_id) search.set("origin_id", params.origin_id);
  if (params.incoterm) search.set("incoterm", params.incoterm);
  if (params.lang) search.set("lang", params.lang);
  if (params.download) search.set("download", "true");
  return `/api/quotes/incoterms/assay-pdf?${search.toString()}`;
}

export interface QuoteSubmitPayload {
  symbol: string;
  market_mode: "physical" | "digital";
  side: "buy" | "sell";
  quantity: number;
  incoterm?: QuoteIncoterm;
  origin_hub?: string | null;
  destination?: string | null;
  transport_mode?: string | null;
  executed_unit_price?: number;
  total_notional_usd?: number;
  integrity_hash?: string | null;
  notes?: string | null;
}

export interface QuoteSubmitResponse {
  ok: boolean;
  quote_ref: string;
  odoo_lead_id: number;
  odoo_quote_id?: number | null;
  partner_id: number;
  synced_to_quote_model: boolean;
  symbol: string;
  asset_name: string;
  market_mode: string;
  side: string;
  quantity: number;
  unit: string;
  executed_unit_price: number;
  total_notional_usd: number;
  integrity_hash: string;
  kyc_gate: string;
  observer_mode: boolean;
}

export interface QuoteHistoryItem {
  lead_id: number;
  quote_ref: string;
  name: string;
  expected_revenue: number;
  stage: string;
  team: string;
  created_at: string;
}

export async function submitFuelTrackQuoteToOdoo(
  payload: QuoteSubmitPayload
): Promise<QuoteSubmitResponse> {
  const resp = await httpClient.post<QuoteSubmitResponse>("/quotes/submit", payload);
  return resp.data;
}

export async function listMyFuelTrackQuotes(limit = 20): Promise<{
  odoo_connected: boolean;
  total: number;
  items: QuoteHistoryItem[];
}> {
  const resp = await httpClient.get("/quotes/mine", { params: { limit } });
  return resp.data;
}

export async function submitKycExpress(payload: KycSubmitPayload): Promise<KycSubmitResponse> {
  const resp = await httpClient.post<KycSubmitResponse>("/auth/kyc/submit", payload);
  return resp.data;
}

export async function fetchKycStatus(): Promise<KycStatusResponse> {
  const resp = await httpClient.get<KycStatusResponse>("/auth/kyc/status");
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
