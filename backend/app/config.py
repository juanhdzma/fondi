import os
from dataclasses import dataclass

DEFAULT_ADMIN_PASSWORD = "admin"
MAX_IMPORT_BYTES = 5 * 1024 * 1024
REQUEST_BODY_MARGIN_BYTES = 64 * 1024
MAX_XLSX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024
MAX_XLSX_ROWS = 60_000
MAX_XLSX_COLUMNS = 30
BACKUP_STARTUP_GRACE_S = 60
AUTH_MAX_FAILS = 10
AUTH_WINDOW_S = 300
STALE_AFTER_DAYS = 7
TRM_DESVIACION_AVISO = 0.15
SPARKLINE_MAX_POINTS = 80
TRM_URL = "https://www.datos.gov.co/resource/32sa-8pi3.json?$limit=1&$order=vigenciadesde+DESC"
TRM_TIMEOUT_S = 4
TRM_TTL_S = 3600
TRM_RETRY_S = 60

CSP = (
    "default-src 'self'; "
    "connect-src 'self'; "
    "img-src 'self' data:; "
    "style-src 'self' 'unsafe-inline'; "
    "script-src 'self'; "
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)


PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()"


@dataclass(frozen=True)
class Settings:
    admin_password: str
    static_dir: str
    serve_static: bool
    allowed_origins: list[str]
    backup_interval_h: float
    trust_proxy: bool
    log_level: str
    app_version: str
    enable_docs: bool


def load_settings() -> Settings:
    env = os.environ.get
    return Settings(
        # The "admin" default is deliberate: the app must not become unusable if the variable is forgotten.
        admin_password=env("ADMIN_PASSWORD", "").strip() or DEFAULT_ADMIN_PASSWORD,
        static_dir=env("STATIC_DIR", os.path.join(os.path.dirname(__file__), "..", "static")),
        serve_static=env("SERVE_STATIC", "1").strip().lower() not in ("0", "false", "no"),
        # Empty means no cross-origin; without the filter "" produced [""] by accident.
        allowed_origins=[o.strip() for o in env("ALLOWED_ORIGINS", "").split(",") if o.strip()],
        backup_interval_h=float(env("BACKUP_INTERVAL_H", "24")),
        trust_proxy=env("TRUST_PROXY", "").strip().lower() in ("1", "true", "yes"),
        log_level=env("LOG_LEVEL", "INFO").upper(),
        app_version=env("APP_VERSION", "dev"),
        enable_docs=env("ENABLE_DOCS", "").strip().lower() in ("1", "true", "yes"),
    )
