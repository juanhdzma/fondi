import json
import logging
import math
import threading
import time
import urllib.request

from .config import TRM_MAX_RESPONSE_BYTES, TRM_MAX_STALE_S, TRM_RETRY_S, TRM_TIMEOUT_S, TRM_TTL_S, TRM_URL
from .domain import MAX_TRM

log = logging.getLogger("fondi")


def fetch_remote() -> float:
    with urllib.request.urlopen(TRM_URL, timeout=TRM_TIMEOUT_S) as response:
        trm = float(json.loads(response.read(TRM_MAX_RESPONSE_BYTES))[0]["valor"])
    if not math.isfinite(trm) or not 0 < trm <= MAX_TRM:
        raise ValueError(f"TRM inválida: {trm}")
    return trm


class TrmProvider:
    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._state_lock = threading.Lock()
        self._fetch_lock = threading.Lock()
        self._trm = None
        self._fetched_at = 0.0
        self._failed_at = None

    def get(self):
        answered, value = self._answer_without_fetching()
        if answered:
            return value
        # One fetch at a time and outside _state_lock: the others wait at most one timeout and
        # reread the result (or the recent failure) without repeating the call.
        with self._fetch_lock:
            answered, value = self._answer_without_fetching()
            if answered:
                return value
            try:
                trm = fetch_remote()
            except Exception as error:
                log.warning("trm no disponible error=%s", error)
                with self._state_lock:
                    self._failed_at = self._clock()
                    return self._stale()
            with self._state_lock:
                self._trm, self._fetched_at, self._failed_at = trm, self._clock(), None
            return {"trm": trm, "fresca": True}

    def _answer_without_fetching(self):
        with self._state_lock:
            now = self._clock()
            if self._trm is not None and now - self._fetched_at < TRM_TTL_S:
                return True, {"trm": self._trm, "fresca": True}
            if self._failed_at is not None and now - self._failed_at < TRM_RETRY_S:
                return True, self._stale()
        return False, None

    def _stale(self):
        if self._trm is None or self._clock() - self._fetched_at > TRM_MAX_STALE_S:
            return None
        return {"trm": self._trm, "fresca": False}
