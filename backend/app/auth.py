import ipaddress
import logging
import secrets
import threading
import time

from fastapi import Header, HTTPException, Request

from . import http_messages
from .config import AUTH_MAX_FAILS, AUTH_WINDOW_S, Settings

log = logging.getLogger("fondi")

UNKNOWN_CLIENT = "desconocida"


# An IPv6 client gets a whole /64 (IPv4-mapped addresses count as IPv4): rotating the low bits must not buy new attempts.
def rate_limit_key(ip: str) -> str:
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return ip
    if address.version == 6 and address.ipv4_mapped:
        address = address.ipv4_mapped
    if address.version == 6:
        return str(ipaddress.ip_network(f"{ip}/64", strict=False))
    return str(address)


class AdminGuard:
    def __init__(self, settings: Settings):
        self._password = settings.admin_password
        self._trust_proxy = settings.trust_proxy
        self._fails: dict[str, tuple[int, float]] = {}
        self._purged_at = float("-inf")
        self._lock = threading.Lock()

    def client_ip(self, request: Request) -> str:
        if self._trust_proxy:
            forwarded = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
            if forwarded:
                return forwarded
        return request.client.host if request.client else UNKNOWN_CLIENT

    # Once per window, not per failure: a scan of every counter on each failure was quadratic under many clients.
    def _purge_expired(self, now: float) -> None:
        if now - self._purged_at <= AUTH_WINDOW_S:
            return
        self._purged_at = now
        for stale in [k for k, (_, ts) in self._fails.items() if now - ts > AUTH_WINDOW_S]:
            del self._fails[stale]

    # compare_digest on str raises TypeError for non-ASCII keys (an "ñ" gave a 500 instead of a 401). HTTP headers
    # arrive decoded as Latin-1, so the original bytes come back with encode("latin-1"): the client sends the
    # UTF-8 bytes of the key (the browser cannot put a character above U+00FF in a header any other way).
    def require_admin(self, request: Request, x_admin_key: str = Header(default="")):
        ip = self.client_ip(request)
        key = rate_limit_key(ip)
        now = time.monotonic()

        with self._lock:
            attempts, since = self._fails.get(key, (0, now))
            if now - since > AUTH_WINDOW_S:
                attempts, since = 0, now
            if attempts >= AUTH_MAX_FAILS:
                if attempts == AUTH_MAX_FAILS:
                    self._fails[key] = (attempts + 1, since)
                    log.warning("auth bloqueada ip=%r", ip)
                raise HTTPException(status_code=429, detail=http_messages.TOO_MANY_ATTEMPTS)

            if not secrets.compare_digest(x_admin_key.encode("latin-1", "replace"), self._password.encode()):
                self._purge_expired(now)
                self._fails[key] = (attempts + 1, since)
                log.warning("auth fallida ip=%r intentos=%d", ip, attempts + 1)
                raise HTTPException(status_code=401, detail=http_messages.WRONG_KEY)
