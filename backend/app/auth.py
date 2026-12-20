import ipaddress
import logging
import secrets
import threading
import time

from fastapi import Header, HTTPException, Request

from .config import AUTH_MAX_FAILS, AUTH_WINDOW_S, Settings

log = logging.getLogger("fondi")

UNKNOWN_CLIENT = "desconocida"


# Un cliente IPv6 recibe un /64 entero: rotar la parte baja de la dirección no debe dar intentos nuevos.
def rate_limit_key(ip: str) -> str:
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return ip
    if address.version == 6:
        return str(ipaddress.ip_network(f"{ip}/64", strict=False))
    return str(address)


class AdminGuard:
    def __init__(self, settings: Settings):
        self._password = settings.admin_password
        self._trust_proxy = settings.trust_proxy
        self._fails: dict[str, tuple[int, float]] = {}
        self._lock = threading.Lock()

    def client_ip(self, request: Request) -> str:
        if self._trust_proxy:
            forwarded = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
            if forwarded:
                return forwarded
        return request.client.host if request.client else UNKNOWN_CLIENT

    # compare_digest sobre str tira TypeError con no-ASCII (una "ñ" daba 500 en vez de 401).
    def require_admin(self, request: Request, x_admin_key: str = Header(default="")):
        ip = self.client_ip(request)
        key = rate_limit_key(ip)
        now = time.monotonic()

        with self._lock:
            attempts, since = self._fails.get(key, (0, now))
            if now - since > AUTH_WINDOW_S:
                attempts, since = 0, now
            if attempts >= AUTH_MAX_FAILS:
                raise HTTPException(status_code=429, detail="Demasiados intentos fallidos, espera unos minutos")

            if not self._password or not secrets.compare_digest(x_admin_key.encode(), self._password.encode()):
                for stale in [k for k, (_, ts) in self._fails.items() if now - ts > AUTH_WINDOW_S]:
                    del self._fails[stale]
                self._fails[key] = (attempts + 1, since)
                log.warning("auth fallida ip=%s intentos=%d", ip, attempts + 1)
                raise HTTPException(status_code=401, detail="Clave incorrecta")
