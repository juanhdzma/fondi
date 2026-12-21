import ipaddress
import logging
import math
import secrets
import threading
import time
from urllib.parse import urlsplit

from fastapi import Header, HTTPException, Request

from . import http_messages
from .config import AUTH_MAX_FAILS, AUTH_MAX_TRACKED, AUTH_WINDOW_S, Settings

log = logging.getLogger("fondi")

UNKNOWN_CLIENT = "desconocida"


# Some proxies append "ip:port" or "[ipv6]:port": counting by that text would give every connection its own counter.
def _without_port(raw: str) -> str:
    try:
        host = urlsplit(f"//{raw}").hostname
        ipaddress.ip_address(host or "")
    except ValueError:
        return UNKNOWN_CLIENT
    return rate_limit_key(host)


# An IPv6 client gets a whole /64 (IPv4-mapped addresses count as IPv4): rotating the low bits must not buy new attempts.
def rate_limit_key(ip: str) -> str:
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return _without_port(ip)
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
        self._overflow: tuple[int, float] = (0, 0.0)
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

    # A bounded map: a flood of distinct /64 prefixes cannot grow it without limit. When full it forgets the
    # oldest counter that is not blocked yet; if every one is blocked, newcomers share one overflow counter so
    # the limit still applies to them (failing open here let an attacker with 10,000 prefixes guess for free).
    def _is_overflow(self, key: str, now: float) -> bool:
        if key in self._fails or len(self._fails) < AUTH_MAX_TRACKED:
            return False
        self._purge_expired(now)
        return len(self._fails) >= AUTH_MAX_TRACKED and all(n >= AUTH_MAX_FAILS for n, _ in self._fails.values())

    def _record_failure(self, key: str, attempts: int, since: float, overflow: bool) -> None:
        if overflow:
            self._overflow = (attempts + 1, since)
            return
        if key not in self._fails:
            while len(self._fails) >= AUTH_MAX_TRACKED:
                del self._fails[next(k for k, (n, _) in self._fails.items() if n < AUTH_MAX_FAILS)]
        self._fails[key] = (attempts + 1, since)

    # compare_digest on str raises TypeError for non-ASCII keys (an "ñ" gave a 500 instead of a 401). HTTP headers
    # arrive decoded as Latin-1, so the original bytes come back with encode("latin-1"): the client sends the
    # UTF-8 bytes of the key (the browser cannot put a character above U+00FF in a header any other way).
    def require_admin(self, request: Request, x_admin_key: str = Header(default="")):
        ip = self.client_ip(request)
        now = time.monotonic()

        with self._lock:
            key = rate_limit_key(ip)
            overflow = self._is_overflow(key, now)
            attempts, since = self._overflow if overflow else self._fails.get(key, (0, now))
            if now - since > AUTH_WINDOW_S:
                attempts, since = 0, now
            if attempts >= AUTH_MAX_FAILS:
                if attempts == AUTH_MAX_FAILS:
                    self._record_failure(key, attempts, since, overflow)
                    log.warning("auth bloqueada ip=%r", ip)
                retry_after = max(1, math.ceil(AUTH_WINDOW_S - (now - since)))
                raise HTTPException(
                    status_code=429, detail=http_messages.TOO_MANY_ATTEMPTS, headers={"Retry-After": str(retry_after)},
                )

            if not secrets.compare_digest(x_admin_key.encode("latin-1", "replace"), self._password.encode()):
                self._purge_expired(now)
                self._record_failure(key, attempts, since, overflow)
                log.warning("auth fallida ip=%r intentos=%d", ip, attempts + 1)
                raise HTTPException(status_code=401, detail=http_messages.WRONG_KEY)
