import logging

from fastapi.responses import JSONResponse

from . import http_messages

log = logging.getLogger("fondi")


# Without this FastAPI reads and parses the whole body (50 MB of JSON = ~200 MB of RSS) before require_admin runs.
class BodySizeLimit:
    def __init__(self, app, max_bytes: int):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        declared = dict(scope["headers"]).get(b"content-length")
        if declared and declared.isdigit() and int(declared) > self.max_bytes:
            return await self._reject(scope, receive, send)

        received = 0
        rejected = False

        # FastAPI turns any exception while reading the body into a 400, so the 413 is answered here
        # and a disconnect is simulated so the app stops reading.
        async def counting_receive():
            nonlocal received, rejected
            message = await receive()
            if message["type"] == "http.request" and not rejected:
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    rejected = True
                    await self._reject(scope, receive, send)
            return {"type": "http.disconnect"} if rejected else message

        async def guarded_send(message):
            if not rejected:
                await send(message)

        await self.app(scope, counting_receive, guarded_send)

    async def _reject(self, scope, receive, send):
        log.warning("body rechazado por tamaño max_bytes=%d", self.max_bytes)
        response = JSONResponse({"detail": http_messages.REQUEST_TOO_LARGE}, status_code=413)
        await response(scope, receive, send)
