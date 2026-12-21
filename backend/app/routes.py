import asyncio
import logging
import sqlite3

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Query, Request
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException as StarletteHTTPException
from fastapi.responses import Response

from .auth import AdminGuard
from . import dates, http_messages, messages, panel_messages
from .meta import build_meta
from .config import MAX_IMPORT_BYTES
from .db import fetch_all, get_conn, last_snapshot, last_trm, participant_log, read_conn, replace_all, total_cuotas
from .errors import required_message
from .catalog import MOVEMENT_PERIOD_DEFAULT, MOVEMENT_TYPE_ALL
from .rates import purchase_rate, reference_trm
from .domain import COLUMN_BOUNDS, NAME_MAX_LENGTH, TRM_BOUND, build_avisos, current_price
from .movement_flow import prepare_movement
from .movements_view import build_vista, validate_vista_query
from .participants import build_panel, build_participantes
from .people import known_names, people_counts
from .hero import build_hero
from .idempotency import Idempotency, fingerprint
from .preview import preview_conversion, preview_fondo, preview_movimiento
from .schemas import ConversionPreview, Fondo, Movimiento, MovimientoPreview, Participante, Resumen
from .summary import build_resumen
from .trm import TrmProvider
from .writes import date_floor, validate_movement_date, write_movement, write_participant, write_valuation
from .xlsx import build_workbook, parse_workbook

log = logging.getLogger("fondi")

_IDEMPOTENCY_KEY = Header(default=None, max_length=100, description="Misma clave en el reintento de un guardado cuya respuesta se perdió: no lo duplica.")
_TRM_QUERY = Query(default=None, allow_inf_nan=False, **TRM_BOUND)
XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _ok(message: str) -> dict:
    return {"ok": True, "message": message}


def build_router(guard: AdminGuard, trm_provider: TrmProvider | None = None) -> APIRouter:
    router = APIRouter(prefix="/api")
    trm_provider = trm_provider or TrmProvider()
    admin = [Depends(guard.require_admin)]
    idempotent = Idempotency()

    @router.get("/health")
    @router.head("/health", include_in_schema=False)
    def health():
        try:
            with get_conn() as conn:
                conn.execute("SELECT 1")
        except sqlite3.Error:
            raise HTTPException(status_code=503, detail=messages.base_de_datos_no_responde()) from None
        return {"ok": True}

    @router.post("/auth/verify", dependencies=admin)
    def verify_auth():
        return {"ok": True}

    @router.get("/all")
    def get_all():
        with read_conn() as conn:
            ultima = last_snapshot(conn)
            total = total_cuotas(conn)
            floor = date_floor(conn)
            events = participant_log(conn)
        now = dates.utc_now()
        return {
            "participantes_resumen": panel_messages.participantes_resumen(*people_counts(events)),
            "ahora": dates.now_local(now),
            "fondo": {
                "ultima": {"valor_total": ultima["valor_total"]} if ultima else None,
                "fecha_minima": floor,
                "frescura": dates.freshness(ultima["fecha"], dates.today_local(now)) if ultima else None,
            },
            "meta": build_meta(),
            "avisos": build_avisos(total, ultima["cuotas_circ"] if ultima else None),
        }

    @router.get("/trm")
    def get_trm():
        found = trm_provider.get()
        if found is None:
            raise HTTPException(status_code=502, detail=messages.trm_no_disponible())
        return found

    @router.get("/grafica/hero")
    def get_hero(trm: float | None = _TRM_QUERY):
        data = fetch_all()
        return build_hero(data["historial_fondo"], data["movimientos"], dates.today_local(), trm)

    @router.post("/movimiento/preview")
    def post_movimiento_preview(m: MovimientoPreview):
        with read_conn() as conn:
            prepared = prepare_movement(
                conn, m.persona, m.tipo, m.monto, m.valor_total, m.retiro_total, m.trm,
                purchase_rate(m.tipo, m.monto, m.monto_cop, m.trm_dia),
            )
            if m.fecha:
                validate_movement_date(conn, m.fecha, prepared.persona)
            current = last_snapshot(conn)
        return preview_movimiento(m, prepared, current_price(current))

    @router.post("/movimiento/conversion")
    def post_movimiento_conversion(c: ConversionPreview):
        with read_conn() as conn:
            reference = reference_trm(c.trm, last_trm(conn))
        return preview_conversion(c.monto, c.monto_cop, c.trm_dia, reference)

    @router.get("/fondo/preview")
    def get_fondo_preview(valor_total: float = Query(allow_inf_nan=False, **COLUMN_BOUNDS["valor_total"])):
        with read_conn() as conn:
            total = total_cuotas(conn)
            current = last_snapshot(conn)
        return preview_fondo(valor_total, total, current_price(current))

    @router.get("/resumen", response_model=Resumen)
    def get_resumen(trm: float | None = _TRM_QUERY):
        data = fetch_all()
        return build_resumen(data["historial_fondo"], data["movimientos"], data["participantes_config"], trm)

    @router.get("/participantes")
    def get_participantes():
        data = fetch_all()
        return build_participantes(data["historial_fondo"], data["movimientos"], data["participantes_config"])

    @router.get("/participantes/{nombre:path}")
    def get_participante(nombre: str = Path(max_length=NAME_MAX_LENGTH), trm: float | None = _TRM_QUERY):
        data = fetch_all()
        events, movimientos = data["participantes_config"], data["movimientos"]
        if nombre not in known_names(events, movimientos):
            raise HTTPException(status_code=404, detail=messages.participante_desconocido(nombre))
        return build_panel(nombre, data["historial_fondo"], movimientos, events, trm, dates.today_local())

    @router.get("/movimientos/vista")
    def get_vista(
        persona: str = Query(default="", max_length=NAME_MAX_LENGTH), tipo: str = MOVEMENT_TYPE_ALL,
        q: str = Query(default="", max_length=NAME_MAX_LENGTH), periodo: str = MOVEMENT_PERIOD_DEFAULT,
    ):
        validate_vista_query(tipo, periodo)
        data = fetch_all()
        events, movimientos = data["participantes_config"], data["movimientos"]
        people = build_participantes(data["historial_fondo"], movimientos, events)
        return build_vista(
            movimientos, events, people, dates.today_local(), persona=persona, tipo=tipo, q=q, periodo=periodo,
        )

    @router.post("/movimiento", status_code=201, dependencies=admin)
    def post_movimiento(m: Movimiento, idempotency_key: str | None = _IDEMPOTENCY_KEY):
        def write():
            with get_conn() as conn:
                prepared = write_movement(conn, m)
            log.info(
                "movimiento persona=%r tipo=%s retiro_total=%s monto=%s cuotas=%.4f fecha=%s valuacion=%s",
                prepared.persona, m.tipo, m.retiro_total, m.monto, prepared.calculated.cuotas, m.fecha, m.fondo.valor_total,
            )
            return _ok(messages.movimiento_guardado(m.tipo, prepared.persona, m.monto, m.retiro_total))

        return idempotent.run("movimiento", idempotency_key, fingerprint(m), write)

    @router.post("/fondo", status_code=201, dependencies=admin)
    def post_fondo(f: Fondo, idempotency_key: str | None = _IDEMPOTENCY_KEY):
        def write():
            with get_conn() as conn:
                valuation = write_valuation(conn, f)
            log.info(
                "valuacion valor_total=%s precio_cuota=%.6f cuotas_circ=%.4f fecha=%s",
                f.valor_total, valuation.precio_cuota, valuation.cuotas_circ, f.fecha,
            )
            return _ok(messages.valuacion_guardada(f.valor_total))

        return idempotent.run("fondo", idempotency_key, fingerprint(f), write)

    @router.post("/participante", status_code=201, dependencies=admin)
    def post_participante(p: Participante, idempotency_key: str | None = _IDEMPOTENCY_KEY):
        def write():
            with get_conn() as conn:
                nombre = write_participant(conn, p)
            log.info("participante nombre=%r accion=%s fecha=%s", nombre, p.accion, p.fecha)
            return _ok(messages.participante_guardado(nombre, p.accion))

        return idempotent.run("participante", idempotency_key, fingerprint(p), write)

    @router.get("/export")
    def export_xlsx():
        data = fetch_all()
        buf = build_workbook(data["historial_fondo"], data["movimientos"], data["participantes_config"])
        return Response(
            buf.getvalue(),
            media_type=XLSX_MEDIA_TYPE,
            headers={"Content-Disposition": "attachment; filename=fondi-export.xlsx"},
        )

    @router.post("/import", dependencies=admin)
    async def import_xlsx(request: Request):
        # Reading the form here, not as a parameter, so require_admin answers before FastAPI spools the upload to disk.
        try:
            form = await request.form()
        except StarletteHTTPException:
            raise HTTPException(status_code=400, detail=http_messages.UPLOAD_UNREADABLE) from None
        try:
            file = form.get("file")
            if not isinstance(file, UploadFile):
                raise HTTPException(status_code=422, detail=required_message("file"))
            content = await _read_capped(file)
        finally:
            await form.close()
        parsed = await asyncio.to_thread(parse_workbook, content)
        backup = await asyncio.to_thread(
            replace_all, parsed["historial_fondo"], parsed["movimientos"], parsed["participantes_config"],
        )

        idempotent.clear()
        counts = {k: len(v) for k, v in parsed.items()}
        log.warning("import destructivo aplicado archivo=%r counts=%s backup=%r", file.filename, counts, backup)
        return _ok(messages.import_aplicado(counts))

    return router


async def _read_capped(file: UploadFile) -> bytes:
    chunks, total = [], 0
    while chunk := await file.read(1 << 20):
        total += len(chunk)
        if total > MAX_IMPORT_BYTES:
            raise HTTPException(status_code=413, detail=messages.exceeds_max_mb("El archivo", MAX_IMPORT_BYTES))
        chunks.append(chunk)
    return b"".join(chunks)
