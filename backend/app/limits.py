import logging

from urllib.parse import urlsplit

from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from starlette.datastructures import Headers, MutableHeaders

from . import http_messages
from .config import CSP, PERMISSIONS_POLICY

log = logging.getLogger("fondi")


# Without this FastAPI reads and parses the whole body (50 MB of JSON = ~200 MB of RSS) before require_admin runs.
class BodySizeLimit:
    def __init__(self, app, max_bytes: int, per_path: dict[str, int] | None = None):
        self.app = app
        self.max_bytes = max_bytes
        self.per_path = per_path or {}

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        limit = self.per_path.get(scope.get("path", ""), self.max_bytes)
        declared = dict(scope["headers"]).get(b"content-length")
        if declared and declared.isdigit() and int(declared) > limit:
            return await self._reject(scope, receive, send, limit)

        received = 0
        rejected = False

        # FastAPI turns any exception while reading the body into a 400, so the 413 is answered here
        # and a disconnect is simulated so the app stops reading.
        async def counting_receive():
            nonlocal received, rejected
            message = await receive()
            if message["type"] == "http.request" and not rejected:
                received += len(message.get("body", b""))
                if received > limit:
                    rejected = True
                    await self._reject(scope, receive, send, limit)
            return {"type": "http.disconnect"} if rejected else message

        async def guarded_send(message):
            if not rejected:
                await send(message)

        await self.app(scope, counting_receive, guarded_send)

    async def _reject(self, scope, receive, send, limit):
        log.warning("body rechazado por tamaño max_bytes=%d", limit)
        response = JSONResponse({"detail": http_messages.REQUEST_TOO_LARGE}, status_code=413)
        await response(scope, receive, send)


# Outermost: every answer carries them, including the ones the host and CORS guards build before the app runs.
class SecurityHeaders:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        api = scope.get("path", "").startswith("/api/")

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Content-Security-Policy"] = CSP
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "no-referrer"
                headers["X-Frame-Options"] = "DENY"
                headers["Permissions-Policy"] = PERMISSIONS_POLICY
                if api:
                    headers["Cache-Control"] = "no-store"
            await send(message)

        await self.app(scope, receive, send_with_headers)


# Lower case, without port, brackets or the trailing dot: "Fondi.lan.:8080" and "[::1]:8000" are valid Host values.
def host_name(header: str) -> str:
    if any(char in header for char in "@\\/"):
        return ""
    try:
        return (urlsplit(f"//{header}").hostname or "").rstrip(".")
    except ValueError:
        return ""


# Starlette's TrustedHostMiddleware answers 400 in plain English text: the contract is {"detail": <Spanish>}.
class AllowedHosts:
    def __init__(self, app, hosts: list[str]):
        self.app = app
        self.hosts = [host_name(host) for host in hosts]

    def _allowed(self, host: str) -> bool:
        return any(host == allowed or (allowed.startswith("*.") and host.endswith(allowed[1:])) for allowed in self.hosts)

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and not self._allowed(host_name(Headers(scope=scope).get("host", ""))):
            response = JSONResponse({"detail": http_messages.HOST_NOT_ALLOWED}, status_code=400)
            return await response(scope, receive, send)
        await self.app(scope, receive, send)


class JsonCORSMiddleware(CORSMiddleware):
    def preflight_response(self, request_headers):
        response = super().preflight_response(request_headers)
        if response.status_code != 400:
            return response
        kept = {k: v for k, v in response.headers.items() if k not in ("content-type", "content-length")}
        return JSONResponse({"detail": http_messages.ORIGIN_NOT_ALLOWED}, status_code=400, headers=kept)
