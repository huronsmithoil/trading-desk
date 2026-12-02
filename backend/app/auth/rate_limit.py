"""Thread-safe in-memory sliding-window rate limiter for auth endpoints."""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

_LOCK = threading.Lock()
_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(key: str, max_attempts: int, window_seconds: int) -> bool:
    """Record an attempt and return True if allowed, False if rate-limited."""
    now = time.monotonic()
    cutoff = now - float(window_seconds)
    with _LOCK:
        bucket = _BUCKETS[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= max_attempts:
            return False
        bucket.append(now)
        return True


def reset_rate_limits() -> None:
    """Clear all rate-limit buckets (for isolated test execution)."""
    with _LOCK:
        _BUCKETS.clear()
