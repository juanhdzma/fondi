import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException

from .auth import AdminGuard
from .backups import AUTO, backup_db, seconds_until_next_auto_backup
from .config import (
    BACKUP_STARTUP_GRACE_S, CSP, DEFAULT_ADMIN_PASSWORD, MAX_IMPORT_BYTES, PERMISSIONS_POLICY, REQUEST_BODY_MARGIN_BYTES,
    Settings, load_settings,
)
from .db import db_path, init_db
from .domain import DomainError
from .errors import domain_error_handler, http_error_handler, validation_error_handler
from .limits import BodySizeLimit
from .routes import build_router

log = logging.getLogger("fondi")


# La gracia inicial evita que pytest o un arranque corto escriban un backup; después duerme solo lo que falta
# desde el último automático, para que reinicios frecuentes no lo posterguen indefinidamente.
async def _periodic_backup(interval_h: float, grace_s: float = BACKUP_STARTUP_GRACE_S, sleep=asyncio.sleep):
    interval_s = interval_h * 3600
    delay = max(grace_s, seconds_until_next_auto_backup(db_path(), interval_s))
    while True:
        await sleep(delay)
        try:
            path = await asyncio.to_thread(backup_db, db_path(), AUTO)
            log.info("backup automático %s", path)
        except Exception:
            log.exception("backup automático falló")
        delay = interval_s


WEAK_PASSWORDS = {DEFAULT_ADMIN_PASSWORD, "change-me"}


def _warn_default_password(settings: Settings):
    if settings.admin_password in WEAK_PASSWORDS:
        log.warning("ADMIN_PASSWORD usa un valor por defecto; define una clave propia antes de exponer la app")


def _make_lifespan(settings: Settings):
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        init_db()
        _warn_default_password(settings)
        log.info(
            "arranque db_path=%s version=%s backup_interval_h=%s log_level=%s",
            db_path(), settings.app_version, settings.backup_interval_h, settings.log_level,
        )
        task = asyncio.create_task(_periodic_backup(settings.backup_interval_h)) if settings.backup_interval_h > 0 else None
        yield
        if task:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task

    return lifespan


# La CSP va como header y no como <meta>: el mismo HTML lo sirve Vite en dev contra otro puerto.
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = CSP
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Permissions-Policy"] = PERMISSIONS_POLICY
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    # uvicorn solo configura sus propios loggers: sin esto los INFO de cada escritura se pierden.
    logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s %(message)s")

    docs = {} if settings.enable_docs else {"docs_url": None, "redoc_url": None, "openapi_url": None}
    app = FastAPI(title="fondi-backend", lifespan=_make_lifespan(settings), **docs)
    app.add_middleware(BodySizeLimit, max_bytes=MAX_IMPORT_BYTES + REQUEST_BODY_MARGIN_BYTES)
    # Solo se usa en dev (front en :8080, back en :8000); X-Admin-Key fuerza preflight en cada POST.
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.allowed_origins, allow_methods=["*"], allow_headers=["*"],
    )
    app.middleware("http")(security_headers)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    app.add_exception_handler(DomainError, domain_error_handler)
    app.add_exception_handler(HTTPException, http_error_handler)
    app.include_router(build_router(AdminGuard(settings)))

    # Al final: el mount "/" captura todo; si el directorio no existe StaticFiles daría 500 en cada request.
    if settings.serve_static and os.path.isdir(settings.static_dir):
        app.mount("/", StaticFiles(directory=settings.static_dir, html=True), name="static")
    return app


app = create_app()
