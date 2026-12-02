"""High-concurrency anti-saturation cache, single-flight coalescing, rate limiter, and circuit breaker."""
from __future__ import annotations

import logging
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Any, Callable, Generic, Literal, Optional, TypeVar

logger = logging.getLogger(__name__)
T = TypeVar("T")


class CircuitOpenError(RuntimeError):
    """Raised when the upstream circuit breaker is open."""


class TokenBucketLimiter:
    """Thread-safe token bucket throttle protecting upstream API keys from bursts."""

    def __init__(self, rate_per_sec: float = 4.0, capacity: float | None = None) -> None:
        self._rate = max(0.1, float(rate_per_sec))
        self._capacity = max(1.0, float(capacity if capacity is not None else max(2.0, self._rate * 2.0)))
        self._tokens = self._capacity
        self._last = time.monotonic()
        self._lock = threading.Lock()

    def acquire(self, timeout_seconds: float = 5.0) -> bool:
        deadline = time.monotonic() + max(0.0, timeout_seconds)
        while True:
            with self._lock:
                now = time.monotonic()
                elapsed = max(0.0, now - self._last)
                self._tokens = min(self._capacity, self._tokens + elapsed * self._rate)
                self._last = now
                if self._tokens >= 1.0:
                    self._tokens -= 1.0
                    return True
                wait_for = (1.0 - self._tokens) / self._rate
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return False
            time.sleep(min(wait_for, remaining, 0.25))


class CircuitBreaker:
    """Thread-safe circuit breaker with bounded exponential open cooldown."""

    def __init__(
        self,
        fail_threshold: int = 3,
        open_seconds: float = 30.0,
        max_open_seconds: float = 120.0,
    ) -> None:
        self._fail_threshold = max(1, int(fail_threshold))
        self._base_open_seconds = max(1.0, float(open_seconds))
        self._max_open_seconds = max(self._base_open_seconds, float(max_open_seconds))
        self._failures = 0
        self._open_count = 0
        self._opened_until = 0.0
        self._lock = threading.Lock()

    @property
    def state(self) -> Literal["CLOSED", "OPEN", "HALF_OPEN"]:
        with self._lock:
            if self._opened_until == 0.0:
                return "CLOSED"
            if time.monotonic() < self._opened_until:
                return "OPEN"
            return "HALF_OPEN"

    def allow_request(self) -> bool:
        with self._lock:
            if self._opened_until == 0.0:
                return True
            return time.monotonic() >= self._opened_until

    def record_success(self) -> None:
        with self._lock:
            self._failures = 0
            self._open_count = 0
            self._opened_until = 0.0

    def record_failure(self) -> None:
        with self._lock:
            self._failures += 1
            if self._failures >= self._fail_threshold:
                backoff = min(
                    self._max_open_seconds,
                    self._base_open_seconds * (2 ** min(self._open_count, 3)),
                )
                self._opened_until = time.monotonic() + backoff
                self._open_count += 1
                logger.warning(
                    "FuelTrack circuit breaker OPEN for %.1fs after %d failures.",
                    backoff,
                    self._failures,
                )


@dataclass
class _CacheEntry:
    value: Any
    fetched_at_epoch: float
    fresh_until: float
    stale_until: float


@dataclass
class CacheResult(Generic[T]):
    value: Optional[T]
    cache_status: Literal["HIT", "STALE", "MISS"]
    stale: bool
    from_fallback: bool
    fetched_at_epoch: float


class SingleFlightSWRCache:
    """Bounded LRU cache with single-flight coalescing and stale-while-revalidate."""

    def __init__(self, max_entries: int = 300, stale_ttl_seconds: float = 1800.0) -> None:
        self._max_entries = max(10, int(max_entries))
        self._stale_ttl = max(30.0, float(stale_ttl_seconds))
        self._entries: OrderedDict[str, _CacheEntry] = OrderedDict()
        self._inflight: dict[str, threading.Event] = {}
        self._inflight_errors: dict[str, BaseException] = {}
        self._refreshing: set[str] = set()
        self._lock = threading.Lock()

        # Observability counters
        self._cache_hits = 0
        self._stale_hits = 0
        self._coalesced_hits = 0
        self._upstream_calls = 0
        self._upstream_errors = 0

    def _put(self, key: str, value: Any, ttl_seconds: float) -> _CacheEntry:
        now_mono = time.monotonic()
        entry = _CacheEntry(
            value=value,
            fetched_at_epoch=time.time(),
            fresh_until=now_mono + max(1.0, float(ttl_seconds)),
            stale_until=now_mono + max(1.0, float(ttl_seconds)) + self._stale_ttl,
        )
        with self._lock:
            self._entries[key] = entry
            self._entries.move_to_end(key)
            while len(self._entries) > self._max_entries:
                self._entries.popitem(last=False)
        return entry

    def _trigger_bg_refresh(
        self,
        key: str,
        ttl_seconds: float,
        loader: Callable[[], Any],
    ) -> None:
        with self._lock:
            if key in self._refreshing or key in self._inflight:
                return
            self._refreshing.add(key)

        def _worker() -> None:
            try:
                with self._lock:
                    self._upstream_calls += 1
                data = loader()
                self._put(key, data, ttl_seconds)
            except Exception as exc:
                with self._lock:
                    self._upstream_errors += 1
                logger.debug("SWR background refresh failed for %s: %s", key, exc)
            finally:
                with self._lock:
                    self._refreshing.discard(key)

        threading.Thread(target=_worker, name=f"swr-{key[:24]}", daemon=True).start()

    def get_or_load(
        self,
        key: str,
        ttl_seconds: float,
        loader: Callable[[], Any],
    ) -> CacheResult[Any]:
        now = time.monotonic()
        stale_candidate: Optional[_CacheEntry] = None
        wait_event: Optional[threading.Event] = None
        is_leader = False

        with self._lock:
            entry = self._entries.get(key)
            if entry is not None:
                self._entries.move_to_end(key)
                if now <= entry.fresh_until:
                    self._cache_hits += 1
                    return CacheResult(
                        value=entry.value,
                        cache_status="HIT",
                        stale=False,
                        from_fallback=False,
                        fetched_at_epoch=entry.fetched_at_epoch,
                    )
                if now <= entry.stale_until:
                    self._stale_hits += 1
                    stale_candidate = entry
                else:
                    stale_candidate = entry

            if stale_candidate is None:
                existing_evt = self._inflight.get(key)
                if existing_evt is not None:
                    self._coalesced_hits += 1
                    wait_event = existing_evt
                else:
                    leader_evt = threading.Event()
                    self._inflight[key] = leader_evt
                    self._inflight_errors.pop(key, None)
                    is_leader = True

        # Fast-path SWR return when stale data is still within stale window
        if stale_candidate is not None and now <= stale_candidate.stale_until:
            self._trigger_bg_refresh(key, ttl_seconds, loader)
            return CacheResult(
                value=stale_candidate.value,
                cache_status="STALE",
                stale=True,
                from_fallback=False,
                fetched_at_epoch=stale_candidate.fetched_at_epoch,
            )

        # Follower waiting on single-flight leader
        if wait_event is not None:
            wait_event.wait(timeout=20.0)
            with self._lock:
                entry = self._entries.get(key)
                if entry is not None:
                    return CacheResult(
                        value=entry.value,
                        cache_status="HIT",
                        stale=False,
                        from_fallback=False,
                        fetched_at_epoch=entry.fetched_at_epoch,
                    )
                return CacheResult(
                    value=None,
                    cache_status="MISS",
                    stale=True,
                    from_fallback=True,
                    fetched_at_epoch=time.time(),
                )

        # Leader (or expired-stale foreground refresh)
        try:
            with self._lock:
                self._upstream_calls += 1
            data = loader()
            saved = self._put(key, data, ttl_seconds)
            return CacheResult(
                value=saved.value,
                cache_status="MISS",
                stale=False,
                from_fallback=False,
                fetched_at_epoch=saved.fetched_at_epoch,
            )
        except Exception as exc:
            with self._lock:
                self._upstream_errors += 1
                if is_leader:
                    self._inflight_errors[key] = exc
            if stale_candidate is not None:
                logger.warning("Serving fallback stale cache for %s due to upstream error: %s", key, exc)
                return CacheResult(
                    value=stale_candidate.value,
                    cache_status="STALE",
                    stale=True,
                    from_fallback=True,
                    fetched_at_epoch=stale_candidate.fetched_at_epoch,
                )
            logger.warning("Cold cache miss and upstream failed for %s: %s", key, exc)
            return CacheResult(
                value=None,
                cache_status="MISS",
                stale=True,
                from_fallback=True,
                fetched_at_epoch=time.time(),
            )
        finally:
            if is_leader:
                with self._lock:
                    evt = self._inflight.pop(key, None)
                    if evt is not None:
                        evt.set()

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()
            self._inflight.clear()
            self._inflight_errors.clear()
            self._refreshing.clear()

    def stats(self) -> dict[str, int]:
        with self._lock:
            return {
                "cache_hits": self._cache_hits,
                "stale_hits": self._stale_hits,
                "coalesced_hits": self._coalesced_hits,
                "upstream_calls": self._upstream_calls,
                "upstream_errors": self._upstream_errors,
                "entries_count": len(self._entries),
            }
