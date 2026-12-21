import logging
import math
import os
from dataclasses import dataclass, field
from urllib.parse import urlsplit

DEFAULT_ADMIN_PASSWORD = "admin"
MAX_IMPORT_BYTES = 5 * 1024 * 1024
REQUEST_BODY_MARGIN_BYTES = 64 * 1024
JSON_BODY_MAX_BYTES = 64 * 1024
MIN_PASSWORD_LENGTH = 12
TRM_MAX_RESPONSE_BYTES = 64 * 1024
MAX_XLSX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024
MAX_XLSX_ROWS = 60_000
MAX_XLSX_COLUMNS = 30
BACKUP_RETRY_S = 3600
BACKUP_STARTUP_GRACE_S = 60
AUTH_MAX_FAILS = 10
AUTH_WINDOW_S = 300
AUTH_MAX_TRACKED = 10_000
TRM_URL = "https://www.datos.gov.co/resource/32sa-8pi3.json?$limit=1&$order=vigenciadesde+DESC"
TRM_TIMEOUT_S = 4
TRM_TTL_S = 3600
TRM_RETRY_S = 60
# Past this the last good rate is not served any more: a stale rate would be saved as today's.
TRM_MAX_STALE_S = 7 * 24 * 3600

CSP = (
    "default-src 'self'; "
    "connect-src 'self'; "
    "img-src 'self' data:; "
    "style-src 'self' 'unsafe-inline'; "
    "script-src 'self'; "
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)


LOOPBACK_HOSTS = ("127.0.0.1", "localhost", "[::1]")

PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()"


@dataclass(frozen=True)
class Settings:
    admin_password: str = field(repr=False)
    static_dir: str
    serve_static: bool
    allowed_origins: list[str]
    backup_interval_h: float
    trust_proxy: bool
    log_level: str
    app_version: str
    enable_docs: bool
    allowed_hosts: list[str]


def _backup_interval(raw: str) -> float:
    try:
        value = float(raw)
    except ValueError:
        value = float("nan")
    if not math.isfinite(value) or value < 0:
        raise ValueError(f"BACKUP_INTERVAL_H debe ser un número finito >= 0 (0 desactiva los backups); recibí {raw!r}")
    return value


def _log_level(raw: str) -> str:
    level = raw.strip().upper()
    if level not in logging.getLevelNamesMapping():
        raise ValueError(f"LOG_LEVEL debe ser uno de {', '.join(logging.getLevelNamesMapping())}; recibí {raw!r}")
    return level


# Lower case, without port, brackets or the trailing dot: "Fondi.lan.:8080" and "[::1]:8000" are valid Host values.
def host_name(header: str) -> str:
    if any(char in header for char in "@\\/"):
        return ""
    try:
        return (urlsplit(f"//{header}").hostname or "").rstrip(".")
    except ValueError:
        return ""


def _allowed_hosts(raw: str) -> list[str]:
    hosts = [h.strip().lower() for h in raw.split(",") if h.strip()]
    for host in hosts:
        if not host_name(host):
            raise ValueError(f"ALLOWED_HOSTS acepta solo nombres de host sin esquema, ruta ni usuario (fondi.lan, *.example.com); recibí {host!r}")
    return hosts


def load_settings() -> Settings:
    env = os.environ.get
    return Settings(
        # The "admin" default is deliberate: the app must not become unusable if the variable is forgotten.
        admin_password=env("ADMIN_PASSWORD", "").strip() or DEFAULT_ADMIN_PASSWORD,
        static_dir=env("STATIC_DIR", os.path.join(os.path.dirname(__file__), "..", "static")),
        serve_static=env("SERVE_STATIC", "1").strip().lower() not in ("0", "false", "no"),
        # Empty means no cross-origin; without the filter "" produced [""] by accident.
        allowed_origins=[o.strip() for o in env("ALLOWED_ORIGINS", "").split(",") if o.strip()],
        backup_interval_h=_backup_interval(env("BACKUP_INTERVAL_H", "24")),
        trust_proxy=env("TRUST_PROXY", "").strip().lower() in ("1", "true", "yes"),
        log_level=_log_level(env("LOG_LEVEL", "INFO")),
        app_version=env("APP_VERSION", "dev"),
        enable_docs=env("ENABLE_DOCS", "").strip().lower() in ("1", "true", "yes"),
        allowed_hosts=_allowed_hosts(env("ALLOWED_HOSTS", "")),
    )
