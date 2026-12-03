"""Pydantic response schemas for FuelTrack markets, OHLCV, and news endpoints."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field


class MarketItem(BaseModel):
    symbol: str
    name: str
    price: float
    unit: str
    change_pct: Optional[float] = None
    direction: Literal["up", "down", "flat"] = "flat"
    category: str
    source: str
    is_physical_eligible: bool
    physical_group: Optional[str] = None
    delivery_mode: Literal["PHYSICAL_ELIGIBLE", "MARKET_REFERENCE"]
    api_gravity: Optional[float] = None
    sulfur_pct: Optional[float] = None
    basin_hub: Optional[str] = None
    country: Optional[str] = None
    source_timestamp: str
    source_url: str
    integrity_hash: str
    sparkline: list[float] = Field(default_factory=list)


class MarketCounts(BaseModel):
    all: int
    physical: int
    filtered: int
    crude_oil: int
    natural_gas: int
    refined_fuels: int


class MarketOverviewResponse(BaseModel):
    source_status: Literal["LIVE", "STALE", "SOURCE_UNAVAILABLE"]
    cache_status: Literal["HIT", "STALE", "MISS"]
    as_of_utc: str
    scope: Literal["all", "physical"]
    counts: MarketCounts
    categories: list[str] = Field(default_factory=list)
    sources: list[str] = Field(default_factory=list)
    benchmarks: list[MarketItem] = Field(default_factory=list)
    items: list[MarketItem] = Field(default_factory=list)


class OhlcvPoint(BaseModel):
    time: int
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0


class OhlcvResponse(BaseModel):
    symbol: str
    timeframe: str
    source_status: Literal["LIVE", "STALE", "SOURCE_UNAVAILABLE"]
    cache_status: Literal["HIT", "STALE", "MISS"]
    as_of_utc: str
    latest_price: Optional[float] = None
    change_pct: Optional[float] = None
    source_url: str
    integrity_hash: str
    candle_interval_seconds: Optional[int] = None
    sox404: Optional[dict] = None
    anti_manipulation: Optional[dict] = None
    points: list[OhlcvPoint] = Field(default_factory=list)


class NewsItem(BaseModel):
    id: str
    title: str
    summary: str
    body: str
    url: str
    publisher: str
    thumbnail_url: Optional[str] = None
    category: str
    published_at: str
    source_timestamp: str
    source_url: str
    integrity_hash: str
    sparkline: list[float] = Field(default_factory=list)


class NewsResponse(BaseModel):
    source_status: Literal["LIVE", "STALE", "SOURCE_UNAVAILABLE"]
    cache_status: Literal["HIT", "STALE", "MISS"]
    as_of_utc: str
    total: int
    categories: list[str] = Field(default_factory=list)
    items: list[NewsItem] = Field(default_factory=list)
