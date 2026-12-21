from . import messages
from .db import begin_write, insert_row, last_snapshot, movement_names, participant_log, total_cuotas
from .domain import calcular_valuacion, cop_del_movimiento, validate_not_before
from .movement_flow import prepare_movement, write_trm
from .people import resolve_action


def _latest_valuation_date(conn):
    latest = last_snapshot(conn)
    return latest["fecha"] if latest else None


def write_movement(conn, m):
    begin_write(conn)
    validate_not_before(m.fecha, _latest_valuation_date(conn), messages.subject_last_valuation())
    prepared = prepare_movement(conn, m.persona, m.tipo, m.monto, m.fondo.valor_total, m.retiro_total, m.fondo.trm)
    calculated = prepared.calculated
    monto_cop, trm_dia = cop_del_movimiento(m.tipo, m.monto, m.monto_cop, m.trm_dia, prepared.trm)
    insert_row(conn, "movimientos", {
        "fecha": m.fecha, "persona": prepared.persona, "tipo": m.tipo, "monto": m.monto,
        "precio_cuota_dia": calculated.precio_antes, "cuotas": calculated.cuotas,
        "monto_cop": monto_cop, "trm_dia": trm_dia,
    })
    insert_row(conn, "historial_fondo", {
        "fecha": m.fecha, "valor_total": m.fondo.valor_total,
        "precio_cuota": calculated.precio_despues, "cuotas_circ": calculated.cuotas_nuevas, "trm": prepared.trm,
    })
    return prepared


def write_valuation(conn, f):
    begin_write(conn)
    validate_not_before(f.fecha, _latest_valuation_date(conn), messages.subject_last_valuation())
    trm = write_trm(conn, f.trm)
    valuation = calcular_valuacion(f.valor_total, total_cuotas(conn))
    insert_row(conn, "historial_fondo", {
        "fecha": f.fecha, "valor_total": f.valor_total,
        "precio_cuota": valuation.precio_cuota, "cuotas_circ": valuation.cuotas_circ, "trm": trm,
    })
    return valuation


def write_participant(conn, p):
    begin_write(conn)
    events = participant_log(conn)
    name = resolve_action(p.nombre, p.accion, events, movement_names(conn))
    own = [e["fecha"] for e in events if e["nombre"].casefold() == name.casefold()]
    validate_not_before(p.fecha, max(own, default=None), messages.subject_last_entry(name))
    insert_row(conn, "participantes_config", {**p.model_dump(), "nombre": name})
    return name
