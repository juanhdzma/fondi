import asyncio
import logging

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse

from .auth import AdminGuard
from . import messages
from .config import AUTH_MAX_FAILS, AUTH_WINDOW_S, MAX_IMPORT_BYTES, TRM_DESVIACION_AVISO
from .db import (
    begin_write, fetch_all, get_conn, has_historial, insert_historial, insert_movimiento, insert_participante,
    last_trm, replace_all, sum_cuotas,
)
from .domain import (
    ACCIONES, TIPOS, TOLERANCIA_CUOTAS, DomainError, build_avisos, calcular_movimiento, calcular_valuacion,
    cop_del_movimiento, validate_saldo,
)
from .schemas import Fondo, Movimiento, Participante, Resumen
from .summary import TRM_MAX, build_resumen
from .xlsx import build_workbook, parse_workbook

log = logging.getLogger("fondi")

TABLES_INVALIDATED = ("historial", "movimientos", "participantes_config")
XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _ok(message: str, invalida: list[str]) -> dict:
    return {"ok": True, "message": message, "invalida": invalida}


def _resolve_trm(conn, sent: float | None) -> float:
    trm = sent if sent is not None else last_trm(conn)
    if trm is None:
        raise DomainError("No hay una TRM disponible; ingresa una")
    return trm


def _build_meta() -> dict:
    return {
        "tipos": list(TIPOS),
        "acciones": list(ACCIONES),
        "tolerancia_cuotas": TOLERANCIA_CUOTAS,
        "auth_max_fails": AUTH_MAX_FAILS,
        "auth_window_s": AUTH_WINDOW_S,
        "trm_desviacion_aviso": TRM_DESVIACION_AVISO,
    }


def build_router(guard: AdminGuard) -> APIRouter:
    router = APIRouter(prefix="/api")
    admin = [Depends(guard.require_admin)]

    @router.get("/health")
    def health():
        return {"ok": True}

    @router.post("/auth/verify", dependencies=admin)
    def verify_auth():
        return {"ok": True}

    @router.get("/all")
    def get_all():
        data = fetch_all()
        return {
            "historial": data["historial_fondo"],
            "movimientos": data["movimientos"],
            "participantes_config": data["participantes_config"],
            "meta": _build_meta(),
            "avisos": build_avisos(data["movimientos"], data["historial_fondo"]),
        }

    @router.get("/resumen", response_model=Resumen)
    def get_resumen(trm: float | None = Query(default=None, allow_inf_nan=False, le=TRM_MAX)):
        data = fetch_all()
        return build_resumen(data["historial_fondo"], data["movimientos"], data["participantes_config"], trm)

    @router.post("/movimiento", status_code=201, dependencies=admin)
    def post_movimiento(m: Movimiento):
        with get_conn() as conn:
            begin_write(conn)
            trm = _resolve_trm(conn, m.fondo.trm)
            total_cuotas, persona_cuotas = sum_cuotas(conn, m.persona)
            calculado = calcular_movimiento(
                m.tipo, m.monto, m.fondo.valor_total, total_cuotas,
                persona_cuotas if m.retiro_total else None,
            )
            validate_saldo(m.persona, persona_cuotas, calculado.cuotas)

            monto_cop, trm_dia = cop_del_movimiento(m.tipo, m.monto, m.monto_cop, m.trm_dia, trm)
            insert_movimiento(conn, {
                "fecha": m.fecha, "persona": m.persona, "tipo": m.tipo, "monto": m.monto,
                "precio_cuota_dia": calculado.precio_antes, "cuotas": calculado.cuotas,
                "monto_cop": monto_cop, "trm_dia": trm_dia,
            })
            insert_historial(conn, {
                "fecha": m.fecha, "valor_total": m.fondo.valor_total,
                "precio_cuota": calculado.precio_despues, "cuotas_circ": calculado.cuotas_nuevas,
                "trm": trm,
            })

        log.info(
            "movimiento persona=%r tipo=%s retiro_total=%s monto=%s cuotas=%.4f fecha=%s valuacion=%s",
            m.persona, m.tipo, m.retiro_total, m.monto, calculado.cuotas, m.fecha, m.fondo.valor_total,
        )
        return _ok(
            messages.movimiento_guardado(m.tipo, m.persona, m.monto, m.retiro_total),
            ["historial", "movimientos"],
        )

    @router.post("/fondo", status_code=201, dependencies=admin)
    def post_fondo(f: Fondo):
        with get_conn() as conn:
            begin_write(conn)
            trm = _resolve_trm(conn, f.trm)
            total_cuotas, _ = sum_cuotas(conn)
            valuacion = calcular_valuacion(f.valor_total, total_cuotas, has_historial(conn))
            insert_historial(conn, {
                "fecha": f.fecha, "valor_total": f.valor_total,
                "precio_cuota": valuacion.precio_cuota, "cuotas_circ": valuacion.cuotas_circ, "trm": trm,
            })

        log.info(
            "valuacion valor_total=%s precio_cuota=%.6f cuotas_circ=%.4f fecha=%s",
            f.valor_total, valuacion.precio_cuota, valuacion.cuotas_circ, f.fecha,
        )
        return _ok(messages.valuacion_guardada(f.valor_total), ["historial"])

    @router.post("/participante", status_code=201, dependencies=admin)
    def post_participante(p: Participante):
        with get_conn() as conn:
            insert_participante(conn, p.model_dump())

        log.info("participante nombre=%r accion=%s fecha=%s", p.nombre, p.accion, p.fecha)
        return _ok(messages.participante_guardado(p.nombre, p.accion), ["participantes_config"])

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
        return _ok(messages.import_aplicado(counts), list(TABLES_INVALIDATED))

    return router


async def _read_capped(file: UploadFile) -> bytes:
    chunks, total = [], 0
    while chunk := await file.read(1 << 20):
        total += len(chunk)
        if total > MAX_IMPORT_BYTES:
            raise HTTPException(status_code=413, detail=messages.exceeds_max_mb("El archivo", MAX_IMPORT_BYTES))
        chunks.append(chunk)
    return b"".join(chunks)
