from dataclasses import dataclass

from .db import last_snapshot, last_trm, participant_log, person_cuotas, total_cuotas
from .domain import MovimientoCalculado, calcular_movimiento, current_price, validate_saldo
from .people import resolve_active
from .rates import resolve_write_trm
from .withdraw_all import validate_retiro_total_monto, validate_retiro_total_valor


@dataclass(frozen=True)
class PreparedMovement:
    persona: str
    trm: float
    total_cuotas: float
    persona_cuotas: float
    calculated: MovimientoCalculado


def write_trm(conn, sent_trm, fallback=None):
    return resolve_write_trm(sent_trm, last_trm(conn) or fallback)


def prepare_movement(conn, persona, tipo, monto, valor_total, retiro_total, sent_trm, purchase_rate=None) -> PreparedMovement:
    persona = resolve_active(persona, participant_log(conn))
    trm = write_trm(conn, sent_trm, purchase_rate)
    total, own = total_cuotas(conn), person_cuotas(conn, persona)
    if retiro_total:
        last = last_snapshot(conn)
        validate_retiro_total_monto(monto, own, current_price(last))
        validate_retiro_total_valor(monto, valor_total, (last or {}).get("valor_total", 0))
    calculated = calcular_movimiento(tipo, monto, valor_total, total, own if retiro_total else None)
    validate_saldo(persona, own, calculated.cuotas)
    return PreparedMovement(persona, trm, total, own, calculated)
