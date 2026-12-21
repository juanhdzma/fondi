import threading
import time
from collections import OrderedDict
from collections.abc import Callable

IDEMPOTENCY_TTL_S = 600
IDEMPOTENCY_MAX_ENTRIES = 1000


# A write whose answer got lost (timeout, dropped connection) is retried by the browser with the same key:
# the log is append-only, so without this the retry would insert the movement twice. In memory on purpose:
# it only has to cover a retry seconds later, and a restart forgets it like the rate limiter does.
class Idempotency:
    def __init__(self, ttl: float = IDEMPOTENCY_TTL_S, max_entries: int = IDEMPOTENCY_MAX_ENTRIES):
        self._ttl = ttl
        self._max = max_entries
        self._done: OrderedDict[tuple[str, str], tuple[float, dict]] = OrderedDict()
        self._lock = threading.Lock()

    def run(self, scope: str, key: str | None, write: Callable[[], dict]) -> dict:
        if not key:
            return write()
        slot = (scope, key)
        with self._lock:
            now = time.monotonic()
            while self._done and next(iter(self._done.values()))[0] <= now:
                self._done.popitem(last=False)
            if slot in self._done:
                return self._done[slot][1]
            result = write()
            self._done[slot] = (now + self._ttl, result)
            while len(self._done) > self._max:
                self._done.popitem(last=False)
            return result
