from dataclasses import dataclass

from .db import last_trm, participant_log, sum_cuotas
from .domain import MovimientoCalculado, calcular_movimiento, resolve_write_trm, validate_saldo
from .people import resolve_active


@dataclass(frozen=True)
class PreparedMovement:
    persona: str
    trm: float
    total_cuotas: float
    persona_cuotas: float
    calculated: MovimientoCalculado


def prepare_movement(conn, persona, tipo, monto, valor_total, retiro_total, sent_trm) -> PreparedMovement:
    persona = resolve_active(persona, participant_log(conn))
    trm = resolve_write_trm(sent_trm, last_trm(conn))
    total_cuotas, persona_cuotas = sum_cuotas(conn, persona)
    calculated = calcular_movimiento(tipo, monto, valor_total, total_cuotas, persona_cuotas if retiro_total else None)
    validate_saldo(persona, persona_cuotas, calculated.cuotas)
    return PreparedMovement(persona, trm, total_cuotas, persona_cuotas, calculated)
