import logging
import sqlite3
from http import HTTPStatus

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.utils import is_body_allowed_for_status_code
from starlette.exceptions import HTTPException
from starlette.status import HTTP_404_NOT_FOUND, HTTP_405_METHOD_NOT_ALLOWED

from . import http_messages, messages
from .domain import ENUM_COLUMNS, DomainError

log = logging.getLogger("fondi")

FIELD_LABELS = {
    "fecha": "Fecha",
    "persona": "Persona",
    "nombre": "Nombre",
    "tipo": "Tipo",
    "accion": "Acción",
    "monto": "Monto",
    "monto_cop": "Monto en COP",
    "trm": "TRM",
    "trm_dia": "TRM del día",
    "valor_total": "Valor del fondo",
    "fondo": "Fondo",
    "retiro_total": "Retiro total",
    "q": "Búsqueda",
    "periodo": "Período",
    "file": "Archivo",
}

STATUS_MESSAGES = {
    HTTP_404_NOT_FOUND: "No encontrado",
    HTTP_405_METHOD_NOT_ALLOWED: "Método no permitido",
}

_MESSAGES = {
    "greater_than": lambda ctx: messages.must_be_greater(ctx["gt"]),
    "greater_than_equal": lambda ctx: messages.must_be_at_least(ctx["ge"]),
    "less_than_equal": lambda ctx: messages.must_be_at_most(ctx["le"]),
    "string_too_short": lambda ctx: f"debe tener al menos {ctx['min_length']} caracteres",
    "string_too_long": lambda ctx: f"no puede pasar de {ctx['max_length']} caracteres",
    "value_error": lambda ctx: str(ctx["error"]),
    "missing": lambda ctx: "es obligatorio",
    "finite_number": lambda ctx: "debe ser un número finito",
    "float_parsing": lambda ctx: "debe ser un número",
    "float_type": lambda ctx: "debe ser un número",
    "string_type": lambda ctx: "debe ser texto",
    "bool_parsing": lambda ctx: "debe ser verdadero o falso",
    "bool_type": lambda ctx: "debe ser verdadero o falso",
    "model_attributes_type": lambda ctx: "el cuerpo debe ser un objeto JSON",
    "json_invalid": lambda ctx: "el cuerpo no es un JSON válido",
}


def _describe(error: dict) -> str:
    loc = error["loc"]
    field = loc[-1] if len(loc) > 1 and isinstance(loc[-1], str) else ""
    if error["type"] == "extra_forbidden":
        return f"Campo no permitido: {field}"
    if error["type"] == "missing" and not field:
        message = "el cuerpo es obligatorio"
    elif error["type"] == "literal_error" and field in ENUM_COLUMNS:
        message = messages.must_be_one_of(ENUM_COLUMNS[field])
    else:
        message = _MESSAGES.get(error["type"], lambda ctx: "valor no válido")(error.get("ctx") or {})
    if not field:
        return message[:1].upper() + message[1:]
    return f"{FIELD_LABELS.get(field, field)}: {message}"


# The default handler echoes the received value (an inf breaks serialization: 422 -> 500) and
# a list of objects that the frontend rendered as "[object Object]".
async def validation_error_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"detail": "; ".join(_describe(e) for e in exc.errors())})


async def domain_error_handler(request: Request, exc: DomainError):
    return JSONResponse(status_code=400, content={"detail": str(exc)})


# Only the generic Starlette detail ("Not Found") is translated; those with their own text (401, 413, 429) pass through.
async def http_error_handler(request: Request, exc: HTTPException):
    if is_body_allowed_for_status_code(exc.status_code):
        detail = exc.detail
        if detail == HTTPStatus(exc.status_code).phrase:
            detail = STATUS_MESSAGES.get(exc.status_code, detail)
        return JSONResponse({"detail": detail}, status_code=exc.status_code, headers=exc.headers)
    return Response(status_code=exc.status_code, headers=exc.headers)


async def unexpected_error_handler(request: Request, exc: Exception):
    if isinstance(exc, sqlite3.OperationalError) and "locked" in str(exc).lower():
        log.warning("base de datos ocupada path=%s", request.url.path)
        return JSONResponse({"detail": http_messages.FUND_BUSY}, status_code=503)
    log.error("error no controlado path=%s", request.url.path, exc_info=exc)
    return JSONResponse({"detail": http_messages.UNEXPECTED_ERROR}, status_code=500)
