import asyncio
import logging
import sqlite3

from fastapi import APIRouter, Depends, File, HTTPException, Path, Query, UploadFile
from fastapi.responses import Response

from .auth import AdminGuard
from . import dates, messages
from .meta import build_meta
from .config import MAX_IMPORT_BYTES
from .db import begin_read, fetch_all, get_conn, last_snapshot, last_trm, participant_log, replace_all, total_cuotas
from .domain import (
    MOVEMENT_PERIOD_DEFAULT, MOVEMENT_TYPE_ALL, NAME_MAX_LENGTH, TRM_BOUND, USD_BOUND, build_avisos, check_choice,
    check_enum, current_price,
)
from .movement_flow import prepare_movement
from .movements_view import build_vista
from .participants import build_panel, build_participantes
from .people import active_names, hidden_names, known_names, resolve_action
from .hero import build_hero
from .preview import preview_conversion, preview_fondo, preview_movimiento
from .schemas import ConversionPreview, Fondo, Movimiento, MovimientoPreview, Participante, Resumen
from .summary import build_resumen
from .trm import TrmProvider
from .writes import write_movement, write_participant, write_valuation
from .xlsx import build_workbook, parse_workbook

log = logging.getLogger("fondi")

_TRM_QUERY = Query(default=None, allow_inf_nan=False, **TRM_BOUND)
XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _ok(message: str) -> dict:
    return {"ok": True, "message": message}


def build_router(guard: AdminGuard, trm_provider: TrmProvider | None = None) -> APIRouter:
    router = APIRouter(prefix="/api")
    trm_provider = trm_provider or TrmProvider()
    admin = [Depends(guard.require_admin)]

    @router.get("/health")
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
        with get_conn() as conn:
            begin_read(conn)
            ultima = last_snapshot(conn)
            total = total_cuotas(conn)
            events = participant_log(conn)
        active = set(active_names(events))
        now = dates.utc_now()
        return {
            "participantes_resumen": messages.participantes_resumen(len(active), len(active & hidden_names(events))),
            "ahora": dates.now_local(now),
            "fondo": {
                "ultima": {"valor_total": ultima["valor_total"]} if ultima else None,
                "fecha_minima": ultima["fecha"] if ultima else None,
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
        with get_conn() as conn:
            begin_read(conn)
            prepared = prepare_movement(conn, m.persona, m.tipo, m.monto, m.valor_total, m.retiro_total, m.trm)
            current = last_snapshot(conn)
        return preview_movimiento(m, prepared, current_price(current))

    @router.post("/movimiento/conversion")
    def post_movimiento_conversion(c: ConversionPreview):
        with get_conn() as conn:
            reference = c.trm if c.trm is not None else last_trm(conn)
        return preview_conversion(c.monto, c.monto_cop, c.trm_dia, reference)

    @router.get("/fondo/preview")
    def get_fondo_preview(valor_total: float = Query(allow_inf_nan=False, **USD_BOUND)):
        with get_conn() as conn:
            begin_read(conn)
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
        if tipo != MOVEMENT_TYPE_ALL:
            check_enum(tipo, "tipo", "Tipo")
        check_choice(periodo, "periodo")
        data = fetch_all()
        events, movimientos = data["participantes_config"], data["movimientos"]
        people = build_participantes(data["historial_fondo"], movimientos, events)
        return build_vista(
            movimientos, events, people, dates.today_local(), persona=persona, tipo=tipo, q=q, periodo=periodo,
        )

    @router.post("/movimiento", status_code=201, dependencies=admin)
    def post_movimiento(m: Movimiento):
        with get_conn() as conn:
            prepared = write_movement(conn, m)

        log.info(
            "movimiento persona=%r tipo=%s retiro_total=%s monto=%s cuotas=%.4f fecha=%s valuacion=%s",
            prepared.persona, m.tipo, m.retiro_total, m.monto, prepared.calculated.cuotas, m.fecha, m.fondo.valor_total,
        )
        return _ok(messages.movimiento_guardado(m.tipo, prepared.persona, m.monto, m.retiro_total))

    @router.post("/fondo", status_code=201, dependencies=admin)
    def post_fondo(f: Fondo):
        with get_conn() as conn:
            valuation = write_valuation(conn, f)

        log.info(
            "valuacion valor_total=%s precio_cuota=%.6f cuotas_circ=%.4f fecha=%s",
            f.valor_total, valuation.precio_cuota, valuation.cuotas_circ, f.fecha,
        )
        return _ok(messages.valuacion_guardada(f.valor_total))

    @router.post("/participante", status_code=201, dependencies=admin)
    def post_participante(p: Participante):
        with get_conn() as conn:
            nombre = write_participant(conn, p)

        log.info("participante nombre=%r accion=%s fecha=%s", nombre, p.accion, p.fecha)
        return _ok(messages.participante_guardado(nombre, p.accion))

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
    async def import_xlsx(file: UploadFile = File(...)):
        content = await _read_capped(file)
        parsed = await asyncio.to_thread(parse_workbook, content)
        await asyncio.to_thread(
            replace_all, parsed["historial_fondo"], parsed["movimientos"], parsed["participantes_config"],
        )

        counts = {k: len(v) for k, v in parsed.items()}
        log.warning("import destructivo aplicado archivo=%r counts=%s", file.filename, counts)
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
