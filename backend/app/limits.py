import logging

from fastapi.responses import JSONResponse

log = logging.getLogger("fondi")


# Sin esto FastAPI lee y parsea el body completo (50 MB de JSON = ~200 MB de RSS) antes de correr require_admin.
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

        # FastAPI convierte cualquier excepción al leer el body en 400, así que se responde 413 desde aquí
        # y se simula la desconexión para que la app no siga leyendo.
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
        response = JSONResponse({"detail": "La solicitud es demasiado grande"}, status_code=413)
        await response(scope, receive, send)
