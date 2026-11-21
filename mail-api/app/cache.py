import threading
import time
from typing import Any, Callable, Dict, Tuple


class TTLCache:
    """Lightweight thread-safe in-memory TTL cache for heavy read-only aggregations."""

    def __init__(self, default_ttl: int = 60, max_size: int = 512):
        self._default_ttl = default_ttl
        self._max_size = max_size
        self._store: Dict[str, Tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> Tuple[bool, Any]:
        now = time.monotonic()
        with self._lock:
            item = self._store.get(key)
            if not item:
                return False, None
            exp, val = item
            if exp < now:
                del self._store[key]
                return False, None
            return True, val

    def set(self, key: str, value: Any, ttl: int | None = None) -> None:
        now = time.monotonic()
        exp = now + (ttl if ttl is not None else self._default_ttl)
        with self._lock:
            if len(self._store) >= self._max_size:
                # Evict expired entries first, then oldest
                expired = [k for k, (e, _) in self._store.items() if e < now]
                for k in expired:
                    del self._store[k]
                if len(self._store) >= self._max_size:
                    oldest_key = min(self._store.items(), key=lambda kv: kv[1][0])[0]
                    del self._store[oldest_key]
            self._store[key] = (exp, value)

    def get_or_compute(
        self, key: str, fn: Callable[[], Any], ttl: int | None = None, bypass: bool = False
    ) -> Any:
        if not bypass:
            hit, val = self.get(key)
            if hit:
                return val
        val = fn()
        self.set(key, val, ttl=ttl)
        return val

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


stats_cache = TTLCache(default_ttl=60, max_size=512)
