from dataclasses import dataclass

from .db import last_trm, participant_log, person_cuotas, total_cuotas
from .domain import MovimientoCalculado, calcular_movimiento, resolve_write_trm, validate_saldo
from .people import resolve_active


@dataclass(frozen=True)
class PreparedMovement:
    persona: str
    trm: float
    total_cuotas: float
    persona_cuotas: float
    calculated: MovimientoCalculado


def write_trm(conn, sent_trm):
    return resolve_write_trm(sent_trm, last_trm(conn))


def prepare_movement(conn, persona, tipo, monto, valor_total, retiro_total, sent_trm) -> PreparedMovement:
    persona = resolve_active(persona, participant_log(conn))
    trm = write_trm(conn, sent_trm)
    total, own = total_cuotas(conn), person_cuotas(conn, persona)
    calculated = calcular_movimiento(tipo, monto, valor_total, total, own if retiro_total else None)
    validate_saldo(persona, own, calculated.cuotas)
    return PreparedMovement(persona, trm, total, own, calculated)
