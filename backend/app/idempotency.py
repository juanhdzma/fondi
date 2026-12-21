import threading
import time
from collections import OrderedDict
from collections.abc import Callable

from fastapi import HTTPException
from pydantic import BaseModel

from . import http_messages

IDEMPOTENCY_TTL_S = 600
IDEMPOTENCY_MAX_ENTRIES = 1000
# What the browser may reuse a key for: shorter than the TTL so a retry never meets an expired entry.
IDEMPOTENCY_REUSE_S = IDEMPOTENCY_TTL_S - 60


# What the client sent, not what the server defaulted: an omitted `fecha` is stamped with the minute of each request.
def fingerprint(model: BaseModel) -> str:
    return model.model_dump_json(exclude_unset=True)


# A write whose answer got lost (timeout, dropped connection) is retried by the browser with the same key:
# the log is append-only, so without this the retry would insert the movement twice. In memory on purpose:
# it only has to cover a retry seconds later, and a restart forgets it like the rate limiter does.
# The key is tied to the body: the same key with other data would answer "saved" for a write that never happened.
class Idempotency:
    def __init__(self, ttl: float = IDEMPOTENCY_TTL_S, max_entries: int = IDEMPOTENCY_MAX_ENTRIES):
        self._ttl = ttl
        self._max = max_entries
        self._done: OrderedDict[tuple[str, str], tuple[float, str, dict]] = OrderedDict()
        self._lock = threading.Lock()

    # A destructive import replaces what a remembered answer claimed was saved.
    def clear(self) -> None:
        with self._lock:
            self._done.clear()

    def run(self, scope: str, key: str | None, body: str, write: Callable[[], dict]) -> dict:
        if not key:
            return write()
        slot = (scope, key)
        with self._lock:
            now = time.monotonic()
            while self._done and next(iter(self._done.values()))[0] <= now:
                self._done.popitem(last=False)
            if slot in self._done:
                _, stored_body, result = self._done[slot]
                if stored_body != body:
                    raise HTTPException(status_code=409, detail=http_messages.IDEMPOTENCY_KEY_REUSED)
                return result
            result = write()
            self._done[slot] = (now + self._ttl, body, result)
            while len(self._done) > self._max:
                self._done.popitem(last=False)
            return result
