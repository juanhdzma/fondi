import asyncio
import logging
import os
import secrets
import time
from contextlib import asynccontextmanager, suppress
from typing import Literal

from fastapi import Depends, FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .db import backup_db, get_conn, init_db, replace_all
from .domain import TOLERANCIA_CUOTAS, calcular_movimiento
from .xlsx import InvalidWorkbook, build_workbook, parse_workbook

# uvicorn solo configura handlers para sus propios loggers: sin esto el logger raíz se queda
# en WARNING y los INFO de cada escritura no salen por ningún lado.
logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
log = logging.getLogger("fondi")

FECHA_RE = r"^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$"

# Default "admin" a propósito: uso familiar sin auth real de por sí (ver README), la
# prioridad es que la app no quede inutilizable si a alguien se le olvida setear la env var.
# Cambiala en el deploy real (ADMIN_PASSWORD en Portainer/.env).
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "admin")
STATIC_DIR = os.environ.get("STATIC_DIR", os.path.join(os.path.dirname(__file__), "..", "static"))
SERVE_STATIC = os.environ.get("SERVE_STATIC", "1").strip().lower() not in ("0", "false", "no")
# En producción front y back quedan en el mismo origen (mismo container/puerto) y esto no
# se usa; en `npm run dev` el frontend corre en :8080 y este backend en :8000 — orígenes
# distintos, así que el browser exige CORS (incluye preflight OPTIONS por el header
# X-Admin-Key). Sin esto, cualquier POST del panel admin falla en dev.
# Vacío = ningún origen cruzado permitido (el caso de prod, mismo origen). Sin el filtro,
# ALLOWED_ORIGINS="" dejaba la lista en [""], que es lo mismo pero por accidente.
ALLOWED_ORIGINS = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "*").split(",") if o.strip()]

# El único destructivo es el import; el resto es append-only. Esta copia periódica cubre lo
# que el backup del import no: corrupción del archivo o un borrado accidental del volumen.
# Vive al lado de la DB, así que NO reemplaza sacar el xlsx a otra máquina (ver README).
BACKUP_INTERVAL_H = float(os.environ.get("BACKUP_INTERVAL_H", "24"))
MAX_IMPORT_BYTES = 5 * 1024 * 1024
# La clave es única y sin sesión: cada request la reintenta. Sin freno, probar claves contra
# /api/auth/verify es gratis e ilimitado.
AUTH_MAX_FAILS = 10
AUTH_WINDOW_S = 300
# Detrás de un reverse proxy todas las requests llegan con la IP del proxy: un solo intento
# fallido de alguien bloquea a todos. Con esto se usa X-Forwarded-For, pero solo si se declara
# que hay un proxy adelante — sin proxy ese header lo pone el cliente y saltarse el límite
# sería mandar uno distinto en cada intento.
TRUST_PROXY = os.environ.get("TRUST_PROXY", "").strip().lower() in ("1", "true", "yes")

CSP = (
    "default-src 'self'; "
    "connect-src 'self' https://www.datos.gov.co; "
    "img-src 'self' data:; "
    "style-src 'self' 'unsafe-inline'; "
    "script-src 'self'; "
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)


async def _backup_periodico():
    while True:
        await asyncio.sleep(BACKUP_INTERVAL_H * 3600)
        try:
            destino = await asyncio.to_thread(backup_db)
            log.info("backup automático %s", destino)
        except Exception:
            log.exception("backup automático falló")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    tarea = asyncio.create_task(_backup_periodico()) if BACKUP_INTERVAL_H > 0 else None
    yield
    if tarea:
        tarea.cancel()
        with suppress(asyncio.CancelledError):
            await tarea


app = FastAPI(title="fondi-backend", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


# La CSP se manda como header y no como <meta> en el index.html a propósito: el mismo HTML
# lo sirve Vite en dev contra el backend en otro puerto, y una CSP con 'self' ahí rompería
# el HMR y las llamadas a :8000. Acá solo aplica cuando este proceso sirve el build.
@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = CSP
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    return response


# El handler default de FastAPI devuelve el valor recibido dentro del cuerpo del 422, y con un
# inf/nan ese cuerpo no se puede serializar: el rechazo terminaba siendo un 500. Además el
# front hace `throw new Error(detail.detail)`, así que un string sirve y la lista daba
# "[object Object]" en el formulario del panel admin.
@app.exception_handler(RequestValidationError)
async def error_de_validacion(request: Request, exc: RequestValidationError):
    partes = []
    for e in exc.errors():
        campo = ".".join(str(x) for x in e["loc"][1:]) or "body"
        partes.append(f"{campo}: {e['msg']}")
    return JSONResponse(status_code=422, content={"detail": "; ".join(partes)})


_auth_fails: dict[str, tuple[int, float]] = {}


def _client_ip(request: Request) -> str:
    if TRUST_PROXY:
        reenviada = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
        if reenviada:
            return reenviada
    return request.client.host if request.client else "desconocida"


# compare_digest sobre str tira TypeError si hay caracteres no-ASCII (una clave con "ñ"
# daba 500 en vez de 401) — comparando bytes eso no pasa.
def require_admin(request: Request, x_admin_key: str = Header(default="")):
    ip = _client_ip(request)
    ahora = time.monotonic()

    intentos, desde = _auth_fails.get(ip, (0, ahora))
    if ahora - desde > AUTH_WINDOW_S:
        intentos, desde = 0, ahora
    if intentos >= AUTH_MAX_FAILS:
        raise HTTPException(status_code=429, detail="Demasiados intentos fallidos, esperá unos minutos")

    if not ADMIN_PASSWORD or not secrets.compare_digest(x_admin_key.encode(), ADMIN_PASSWORD.encode()):
        for vieja in [k for k, (_, ts) in _auth_fails.items() if ahora - ts > AUTH_WINDOW_S]:
            del _auth_fails[vieja]
        _auth_fails[ip] = (intentos + 1, desde)
        log.warning("auth fallida ip=%s intentos=%d", ip, intentos + 1)
        raise HTTPException(status_code=401, detail="Clave incorrecta")

    _auth_fails.pop(ip, None)


# `inf` pasa cualquier gt/ge (inf > 0 es True) y `nan` no tiene constraint que lo frene: sin
# esto un monto infinito se guardaba con 201 y a partir de ahí /api/all respondía 500 para
# siempre (json no serializa inf), con el log append-only y sin forma de borrar la fila.
SIN_INF_NAN = ConfigDict(allow_inf_nan=False, extra="forbid")


class Fondo(BaseModel):
    model_config = SIN_INF_NAN

    fecha: str = Field(pattern=FECHA_RE)
    # ge=0 y no gt=0: un retiro total deja el fondo en 0 con 0 cuotas, y eso es válido.
    valor_total_usd: float = Field(ge=0)
    trm: float = Field(ge=0)


class FondoMovimiento(BaseModel):
    model_config = SIN_INF_NAN

    valor_total_usd: float = Field(ge=0)
    trm: float = Field(ge=0)


class Movimiento(BaseModel):
    model_config = SIN_INF_NAN

    fecha: str = Field(pattern=FECHA_RE)
    persona: str = Field(min_length=1)
    tipo: Literal["aporte", "retiro"]
    monto_usd: float = Field(gt=0)
    monto_cop: float = Field(ge=0)
    trm_dia: float = Field(ge=0)
    fondo: FondoMovimiento
    retiro_total: bool = False

    @model_validator(mode="after")
    def aporte_con_cop(self):
        if self.tipo == "aporte" and self.monto_cop <= 0:
            raise ValueError("un aporte necesita monto_cop mayor a 0")
        if self.tipo == "aporte" and self.retiro_total:
            raise ValueError("retiro_total solo aplica a un retiro")
        return self


class Participante(BaseModel):
    fecha: str = Field(pattern=FECHA_RE)
    nombre: str = Field(min_length=1)
    accion: Literal["agregar", "quitar", "ocultar", "mostrar"]


@app.get("/api/health")
def health():
    return {"ok": True}


@app.post("/api/auth/verify", dependencies=[Depends(require_admin)])
def verify_auth():
    return {"ok": True}


# ORDER BY explícito: sin él el orden es el de inserción, que después de un import es el
# orden de filas del xlsx. El front resuelve "última acción gana" por participante y
# "última valuación" con ese orden, así que unas filas desordenadas cambian el resultado.
@app.get("/api/all")
def get_all():
    with get_conn() as conn:
        historial = conn.execute(
            "SELECT fecha, valor_total, precio_cuota, cuotas_circ, trm FROM historial_fondo "
            "ORDER BY fecha, id"
        ).fetchall()
        movimientos = conn.execute(
            "SELECT fecha, persona, tipo, monto, precio_cuota_dia, cuotas, monto_cop, trm_dia "
            "FROM movimientos ORDER BY fecha, id"
        ).fetchall()
        participantes = conn.execute(
            "SELECT fecha, nombre, accion FROM participantes_config ORDER BY fecha, id"
        ).fetchall()

    return {
        "historial": [dict(r) for r in historial],
        "movimientos": [dict(r) for r in movimientos],
        "participantes_config": [dict(r) for r in participantes],
    }


def _insert_fondo(conn, fecha, valor_total, precio_cuota, cuotas_circ, trm):
    conn.execute(
        "INSERT INTO historial_fondo (fecha, valor_total, precio_cuota, cuotas_circ, trm) "
        "VALUES (?, ?, ?, ?, ?)",
        (fecha, valor_total, precio_cuota, cuotas_circ, trm),
    )


# Un retiro por más cuotas de las que la persona tiene la deja en negativo, y como no hay
# UPDATE ni DELETE eso no se arregla desde la app: solo exportando el xlsx y reimportándolo.
# El front ya lo valida, pero es la regla que no puede depender del navegador.
def _cuotas_circulacion(conn):
    return conn.execute("SELECT COALESCE(SUM(cuotas), 0) AS total FROM movimientos").fetchone()["total"]


def _cuotas_persona(conn, persona):
    return conn.execute(
        "SELECT COALESCE(SUM(cuotas), 0) AS total FROM movimientos WHERE persona = ?", (persona,),
    ).fetchone()["total"]


@app.post("/api/movimiento", status_code=201, dependencies=[Depends(require_admin)])
def post_movimiento(m: Movimiento):
    with get_conn() as conn:
        cuotas_actuales = _cuotas_circulacion(conn)
        actuales = _cuotas_persona(conn, m.persona)
        try:
            calculado = calcular_movimiento(
                m.tipo, m.monto_usd, m.fondo.valor_total_usd, cuotas_actuales,
                actuales if m.retiro_total else None,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from None

        if calculado.cuotas < 0:
            if actuales + calculado.cuotas < -TOLERANCIA_CUOTAS:
                raise HTTPException(
                    status_code=400,
                    detail=f"{m.persona} tiene {actuales:.4f} cuotas y el retiro pide {-calculado.cuotas:.4f}",
                )

        conn.execute(
            "INSERT INTO movimientos (fecha, persona, tipo, monto, precio_cuota_dia, cuotas, monto_cop, trm_dia) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (m.fecha, m.persona, m.tipo, m.monto_usd, calculado.precio_antes, calculado.cuotas, m.monto_cop, m.trm_dia),
        )
        _insert_fondo(
            conn, m.fecha, m.fondo.valor_total_usd, calculado.precio_despues,
            calculado.cuotas_nuevas, m.fondo.trm,
        )

    log.info(
        "movimiento persona=%s tipo=%s retiro_total=%s monto_usd=%s cuotas=%.4f fecha=%s valuacion=%s",
        m.persona, m.tipo, m.retiro_total, m.monto_usd, calculado.cuotas, m.fecha, m.fondo.valor_total_usd,
    )
    return {"ok": True}


@app.post("/api/fondo", status_code=201, dependencies=[Depends(require_admin)])
def post_fondo(f: Fondo):
    with get_conn() as conn:
        cuotas = _cuotas_circulacion(conn)
        if cuotas <= TOLERANCIA_CUOTAS:
            tiene_historial = conn.execute("SELECT 1 FROM historial_fondo LIMIT 1").fetchone()
            if tiene_historial:
                raise HTTPException(status_code=400, detail="No hay cuotas en circulación — registrá primero un aporte")
            cuotas = f.valor_total_usd
        precio = f.valor_total_usd / cuotas if cuotas > 0 else 1
        _insert_fondo(conn, f.fecha, f.valor_total_usd, precio, cuotas, f.trm)

    log.info(
        "valuacion valor_total=%s precio_cuota=%.6f cuotas_circ=%.4f fecha=%s",
        f.valor_total_usd, precio, cuotas, f.fecha,
    )
    return {"ok": True}


@app.post("/api/participante", status_code=201, dependencies=[Depends(require_admin)])
def post_participante(p: Participante):
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO participantes_config (fecha, nombre, accion) VALUES (?, ?, ?)",
            (p.fecha, p.nombre, p.accion),
        )

    log.info("participante nombre=%s accion=%s fecha=%s", p.nombre, p.accion, p.fecha)
    return {"ok": True}


@app.get("/api/export")
def export_xlsx():
    data = get_all()
    buf = build_workbook(data["historial"], data["movimientos"], data["participantes_config"])
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=fondi-export.xlsx"},
    )


@app.post("/api/import", dependencies=[Depends(require_admin)])
async def import_xlsx(file: UploadFile = File(...)):
    # Se lee por partes con tope: un xlsx real de esta app pesa kilobytes, y sin límite un
    # upload grande se traga la memoria/disco del container antes de que openpyxl lo mire.
    partes, total = [], 0
    while chunk := await file.read(1 << 20):
        total += len(chunk)
        if total > MAX_IMPORT_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"El archivo supera el máximo de {MAX_IMPORT_BYTES // (1024 * 1024)} MB",
            )
        partes.append(chunk)
    content = b"".join(partes)

    try:
        parsed = parse_workbook(content)
    except InvalidWorkbook as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    replace_all(parsed["historial_fondo"], parsed["movimientos"], parsed["participantes_config"])

    counts = {k: len(v) for k, v in parsed.items()}
    log.warning("import destructivo aplicado archivo=%s counts=%s", file.filename, counts)
    return {"ok": True, "counts": counts}


# Sirve el build de Vite (dist/) — montado al final para que las rutas /api/* de arriba
# tengan prioridad de match sobre el catch-all de archivos estáticos. Si el directorio no
# existe (dev del backend sin build, o tests) simplemente no se monta, en vez de que
# StaticFiles tire 500 en cada request que no matchea una ruta de arriba.
if SERVE_STATIC and os.path.isdir(STATIC_DIR):
    app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
