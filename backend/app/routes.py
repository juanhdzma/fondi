import asyncio
import logging
from datetime import date

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse

from .auth import AdminGuard
from .dates import freshness, today_local
from . import messages
from .config import AUTH_MAX_FAILS, AUTH_WINDOW_S, MAX_IMPORT_BYTES
from .db import (
    begin_write, fetch_all, fund_cuotas, get_conn, has_historial, insert_row, last_snapshot, last_trm,
    movement_names, participant_log, replace_all, sum_cuotas,
)
from .domain import (
    CHART_PERIODS, HERO_DEFAULT_RANGE, HERO_RANGES, MAX_TRM, MAX_USD, MOVEMENT_PERIOD_DAYS, MOVEMENT_PERIODS, NAME_MAX_LENGTH,
    TIPO_LABELS, TIPOS, DomainError, build_avisos, calcular_movimiento, calcular_valuacion, check_enum,
    cop_del_movimiento, current_price, resolve_write_trm, validate_saldo,
)
from .movements_view import build_vista
from .participants import build_panel, build_participantes, known_names
from .people import active_names, hidden_names, resolve_action, resolve_active
from .hero import build_hero
from .preview import preview_conversion, preview_fondo, preview_movimiento
from .schemas import ConversionPreview, Fondo, Movimiento, MovimientoPreview, Participante, Resumen
from .summary import build_resumen
from .trm import TrmProvider
from .xlsx import build_workbook, parse_workbook

log = logging.getLogger("fondi")

_TRM_QUERY = Query(default=None, allow_inf_nan=False, le=MAX_TRM)
XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _ok(message: str) -> dict:
    return {"ok": True, "message": message}


def _write_trm(conn, sent: float | None) -> float:
    return resolve_write_trm(sent, last_trm(conn))


def _build_meta() -> dict:
    return {
        "tipos": [
            {"valor": tipo, "etiqueta": TIPO_LABELS[tipo][0], "etiqueta_filtro": TIPO_LABELS[tipo][1]} for tipo in TIPOS
        ],
        "auth_aviso": messages.auth_aviso(AUTH_MAX_FAILS, AUTH_WINDOW_S),
        "busqueda_max": NAME_MAX_LENGTH,
        "rango_hero_defecto": HERO_DEFAULT_RANGE,
        "periodos_movimientos": [[value, label] for value, label, _ in MOVEMENT_PERIODS],
        "periodos_grafica": [[value, label] for value, label in CHART_PERIODS],
        "rangos_hero": [
            {"valor": key, "nombre": name, "corto": short, "etiqueta": label, "frase": phrase}
            for key, name, short, label, phrase, _ in HERO_RANGES
        ],
    }


def build_router(guard: AdminGuard, trm_provider: TrmProvider | None = None) -> APIRouter:
    router = APIRouter(prefix="/api")
    trm_provider = trm_provider or TrmProvider()
    admin = [Depends(guard.require_admin)]

    @router.get("/health")
    def health():
        with get_conn() as conn:
            conn.execute("SELECT 1")
        return {"ok": True}

    @router.post("/auth/verify", dependencies=admin)
    def verify_auth():
        return {"ok": True}

    @router.get("/all")
    def get_all(hoy: date | None = None):
        with get_conn() as conn:
            ultima = last_snapshot(conn)
            total = fund_cuotas(conn)
            log = participant_log(conn)
        active = set(active_names(log))
        return {
            "participantes_resumen": messages.participantes_resumen(len(active), len(active & hidden_names(log))),
            "fondo": {"ultima": ultima, "frescura": freshness(ultima["fecha"], hoy or today_local()) if ultima else None},
            "meta": _build_meta(),
            "avisos": build_avisos(total, ultima["cuotas_circ"] if ultima else None),
        }

    @router.get("/trm")
    def get_trm():
        found = trm_provider.get()
        if found is None:
            raise HTTPException(status_code=502, detail=messages.trm_no_disponible())
        return found

    @router.get("/grafica/hero")
    def get_hero(trm: float | None = _TRM_QUERY, hoy: date | None = None):
        data = fetch_all()
        return build_hero(data["historial_fondo"], data["movimientos"], hoy or today_local(), trm)

    @router.post("/movimiento/preview")
    def post_movimiento_preview(m: MovimientoPreview):
        with get_conn() as conn:
            persona = resolve_active(m.persona, participant_log(conn))
            total_cuotas, persona_cuotas = sum_cuotas(conn, persona)
            current = last_snapshot(conn)
        return preview_movimiento(m, persona, total_cuotas, persona_cuotas, current_price([current] if current else []))

    @router.post("/movimiento/conversion")
    def post_movimiento_conversion(c: ConversionPreview):
        with get_conn() as conn:
            reference = c.trm if c.trm is not None else last_trm(conn)
        return preview_conversion(c.monto, c.monto_cop, c.trm_dia, reference)

    @router.get("/fondo/preview")
    def get_fondo_preview(valor_total: float = Query(gt=0, le=MAX_USD, allow_inf_nan=False)):
        with get_conn() as conn:
            total = fund_cuotas(conn)
            current = last_snapshot(conn)
        return preview_fondo(valor_total, total, current is not None, current_price([current] if current else []))

    @router.get("/resumen", response_model=Resumen)
    def get_resumen(trm: float | None = _TRM_QUERY):
        data = fetch_all()
        return build_resumen(data["historial_fondo"], data["movimientos"], data["participantes_config"], trm)

    @router.get("/participantes")
    def get_participantes():
        data = fetch_all()
        return build_participantes(data["historial_fondo"], data["movimientos"], data["participantes_config"])

    @router.get("/participantes/{nombre:path}")
    def get_participante(nombre: str, trm: float | None = _TRM_QUERY, hoy: date | None = None):
        data = fetch_all()
        events, movimientos = data["participantes_config"], data["movimientos"]
        if nombre not in known_names(events, movimientos):
            raise HTTPException(status_code=404, detail=messages.participante_desconocido(nombre))
        return build_panel(nombre, data["historial_fondo"], movimientos, events, trm, hoy or today_local())

    @router.get("/movimientos/vista")
    def get_vista(
        persona: str = Query(default="", max_length=NAME_MAX_LENGTH), tipo: str = "all",
        q: str = Query(default="", max_length=NAME_MAX_LENGTH), periodo: str = "todo", hoy: date | None = None,
    ):
        if tipo != "all":
            check_enum(tipo, "tipo")
        if periodo not in MOVEMENT_PERIOD_DAYS:
            raise DomainError(messages.must_be_one_of(MOVEMENT_PERIOD_DAYS))
        data = fetch_all()
        events, movimientos = data["participantes_config"], data["movimientos"]
        people = build_participantes(data["historial_fondo"], movimientos, events)
        return build_vista(
            movimientos, events, people, hoy or today_local(), persona=persona, tipo=tipo, q=q, periodo=periodo,
        )

    @router.post("/movimiento", status_code=201, dependencies=admin)
    def post_movimiento(m: Movimiento):
        with get_conn() as conn:
            begin_write(conn)
            persona = resolve_active(m.persona, participant_log(conn))
            trm = _write_trm(conn, m.fondo.trm)
            total_cuotas, persona_cuotas = sum_cuotas(conn, persona)
            calculado = calcular_movimiento(
                m.tipo, m.monto, m.fondo.valor_total, total_cuotas,
                persona_cuotas if m.retiro_total else None,
            )
            validate_saldo(persona, persona_cuotas, calculado.cuotas)

            monto_cop, trm_dia = cop_del_movimiento(m.tipo, m.monto, m.monto_cop, m.trm_dia, trm)
            insert_row(conn, "movimientos", {
                "fecha": m.fecha, "persona": persona, "tipo": m.tipo, "monto": m.monto,
                "precio_cuota_dia": calculado.precio_antes, "cuotas": calculado.cuotas,
                "monto_cop": monto_cop, "trm_dia": trm_dia,
            })
            insert_row(conn, "historial_fondo", {
                "fecha": m.fecha, "valor_total": m.fondo.valor_total,
                "precio_cuota": calculado.precio_despues, "cuotas_circ": calculado.cuotas_nuevas,
                "trm": trm,
            })

        log.info(
            "movimiento persona=%r tipo=%s retiro_total=%s monto=%s cuotas=%.4f fecha=%s valuacion=%s",
            persona, m.tipo, m.retiro_total, m.monto, calculado.cuotas, m.fecha, m.fondo.valor_total,
        )
        return _ok(messages.movimiento_guardado(m.tipo, persona, m.monto, m.retiro_total))

    @router.post("/fondo", status_code=201, dependencies=admin)
    def post_fondo(f: Fondo):
        with get_conn() as conn:
            begin_write(conn)
            trm = _write_trm(conn, f.trm)
            valuacion = calcular_valuacion(f.valor_total, fund_cuotas(conn), has_historial(conn))
            insert_row(conn, "historial_fondo", {
                "fecha": f.fecha, "valor_total": f.valor_total,
                "precio_cuota": valuacion.precio_cuota, "cuotas_circ": valuacion.cuotas_circ, "trm": trm,
            })

        log.info(
            "valuacion valor_total=%s precio_cuota=%.6f cuotas_circ=%.4f fecha=%s",
            f.valor_total, valuacion.precio_cuota, valuacion.cuotas_circ, f.fecha,
        )
        return _ok(messages.valuacion_guardada(f.valor_total))

    @router.post("/participante", status_code=201, dependencies=admin)
    def post_participante(p: Participante):
        with get_conn() as conn:
            begin_write(conn)
            nombre = resolve_action(p.nombre, p.accion, participant_log(conn), movement_names(conn))
            insert_row(conn, "participantes_config", {**p.model_dump(), "nombre": nombre})

        log.info("participante nombre=%r accion=%s fecha=%s", nombre, p.accion, p.fecha)
        return _ok(messages.participante_guardado(nombre, p.accion))

    @router.get("/export")
    def export_xlsx():
        data = fetch_all()
        buf = build_workbook(data["historial_fondo"], data["movimientos"], data["participantes_config"])
        return StreamingResponse(
            buf,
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
