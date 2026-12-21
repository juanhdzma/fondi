import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .auth import AdminGuard
from .backups import AUTO, backup_db, seconds_until_next_auto_backup
from .config import (
    BACKUP_STARTUP_GRACE_S, CSP, DEFAULT_ADMIN_PASSWORD, JSON_BODY_MAX_BYTES, MAX_IMPORT_BYTES, MIN_PASSWORD_LENGTH,
    LOOPBACK_HOSTS, PERMISSIONS_POLICY, REQUEST_BODY_MARGIN_BYTES, Settings, load_settings,
)
from .db import db_path, init_db
from .domain import DomainError
from .errors import domain_error_handler, http_error_handler, unexpected_error_handler, validation_error_handler
from .limits import BodySizeLimit
from .routes import build_router

log = logging.getLogger("fondi")


# The initial grace keeps pytest or a short run from writing a backup; afterwards it sleeps only what remains
# since the last automatic one, so frequent restarts do not postpone it forever.
async def _periodic_backup(interval_h: float, grace_s: float = BACKUP_STARTUP_GRACE_S, sleep=asyncio.sleep):
    interval_s = interval_h * 3600
    delay = max(grace_s, seconds_until_next_auto_backup(db_path(), interval_s))
    while True:
        await sleep(delay)
        try:
            path = await asyncio.to_thread(backup_db, db_path(), AUTO)
            log.info("backup automático path=%s", path)
        except Exception:
            log.exception("backup automático falló path=%s", db_path())
        delay = interval_s


WEAK_PASSWORDS = {DEFAULT_ADMIN_PASSWORD, "change-me"}


def _warn_default_password(settings: Settings):
    if settings.admin_password in WEAK_PASSWORDS:
        log.warning("ADMIN_PASSWORD usa un valor por defecto; define una clave propia antes de exponer la app")
    elif len(settings.admin_password) < MIN_PASSWORD_LENGTH:
        log.warning("ADMIN_PASSWORD tiene menos de %d caracteres; usa una clave más larga", MIN_PASSWORD_LENGTH)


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


# The CSP is a header, not a <meta>: the same HTML is served by Vite in dev against another port.
async def security_headers(request: Request, call_next):
    try:
        response = await call_next(request)
    except Exception as exc:
        # ServerErrorMiddleware sits outside every middleware: without this the 500 and 503 skip the headers.
        response = await unexpected_error_handler(request, exc)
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
    # uvicorn configures only its own loggers: without this the INFO line of every write is lost.
    logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s %(message)s")

    docs = {} if settings.enable_docs else {"docs_url": None, "redoc_url": None, "openapi_url": None}
    app = FastAPI(title="fondi-backend", lifespan=_make_lifespan(settings), **docs)
    app.add_middleware(
        BodySizeLimit, max_bytes=JSON_BODY_MAX_BYTES, per_path={"/api/import": MAX_IMPORT_BYTES + REQUEST_BODY_MARGIN_BYTES},
    )
    app.middleware("http")(security_headers)
    # Rejects a Host the operator did not list (DNS rebinding against the public reads). Empty = accept any.
    # Loopback stays allowed: the container healthcheck calls it by address.
    if settings.allowed_hosts:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=[*settings.allowed_hosts, *LOOPBACK_HOSTS])
    # Only used in dev (frontend on :8080, backend on :8000); X-Admin-Key forces a preflight on every POST.
    # Outside security_headers so the 4xx/5xx it builds also carry the CORS headers.
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.allowed_origins, allow_methods=["*"], allow_headers=["*"],
    )
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    app.add_exception_handler(DomainError, domain_error_handler)
    app.add_exception_handler(HTTPException, http_error_handler)
    app.add_exception_handler(Exception, unexpected_error_handler)
    app.include_router(build_router(AdminGuard(settings)))

    # Last: the "/" mount captures everything; if the directory is missing StaticFiles would answer 500 on every request.
    if settings.serve_static and os.path.isdir(settings.static_dir):
        app.mount("/", StaticFiles(directory=settings.static_dir, html=True), name="static")
    return app


app = create_app()
