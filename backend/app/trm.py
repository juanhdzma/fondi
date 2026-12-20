import json
import logging
import math
import threading
import time
import urllib.request

from .config import TRM_TIMEOUT_S, TRM_TTL_S, TRM_URL

log = logging.getLogger("fondi")


def fetch_remote() -> float:
    with urllib.request.urlopen(TRM_URL, timeout=TRM_TIMEOUT_S) as response:
        trm = float(json.load(response)[0]["valor"])
    if not math.isfinite(trm) or trm <= 0:
        raise ValueError(f"TRM inválida: {trm}")
    return trm


class TrmProvider:
    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._lock = threading.Lock()
        self._trm = None
        self._fetched_at = 0.0

    def get(self):
        with self._lock:
            if self._trm is not None and self._clock() - self._fetched_at < TRM_TTL_S:
                return {"trm": self._trm, "fresca": True}
            try:
                self._trm, self._fetched_at = fetch_remote(), self._clock()
                return {"trm": self._trm, "fresca": True}
            except Exception as error:
                log.warning("TRM no disponible: %s", error)
                return None if self._trm is None else {"trm": self._trm, "fresca": False}
