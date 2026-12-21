from . import messages
from .dates import short_datetime
from .db import begin_write, insert_row, last_any_movement_date, last_movement_dates, last_snapshot, movement_names, participant_log, person_cuotas, total_cuotas
from .rates import purchase_rate
from .domain import QUITAR, DomainError, calcular_valuacion, cop_del_movimiento, has_shares, validate_not_before as _validate_not_before
from .movement_flow import prepare_movement, write_trm
from .people import resolve_action, same_name


def _latest_valuation_date(conn):
    return (last_snapshot(conn) or {}).get("fecha")


def _last_entry_date(events, name):
    return max((e["fecha"] for e in events if same_name(e["nombre"], name)), default=None)


def _last_movement_date(conn, name):
    return max((date for person, date in last_movement_dates(conn).items() if same_name(person, name)), default=None)


def validate_not_before(fecha, latest, subject):
    _validate_not_before(fecha, latest, subject, short_datetime(latest) if latest else "")


def date_floor(conn):
    return max(filter(None, (_latest_valuation_date(conn), last_any_movement_date(conn))), default=None)


def validate_global_date(conn, fecha):
    validate_not_before(fecha, _latest_valuation_date(conn), messages.subject_last_valuation())
    validate_not_before(fecha, last_any_movement_date(conn), messages.subject_last_any_movement())


def validate_movement_date(conn, fecha, persona):
    validate_global_date(conn, fecha)
    validate_not_before(fecha, _last_entry_date(participant_log(conn), persona), messages.subject_last_entry(persona))


def write_movement(conn, m):
    begin_write(conn)
    prepared = prepare_movement(
        conn, m.persona, m.tipo, m.monto, m.fondo.valor_total, m.retiro_total, m.fondo.trm,
        purchase_rate(m.tipo, m.monto, m.monto_cop, m.trm_dia),
    )
    validate_movement_date(conn, m.fecha, prepared.persona)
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
    validate_global_date(conn, f.fecha)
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
    validate_not_before(p.fecha, _last_entry_date(events, name), messages.subject_last_entry(name))
    validate_not_before(p.fecha, _last_movement_date(conn, name), messages.subject_last_movement(name))
    if p.accion == QUITAR and has_shares(cuotas := person_cuotas(conn, name)):
        raise DomainError(messages.quitar_con_cuotas(name, cuotas))
    insert_row(conn, "participantes_config", {**p.model_dump(), "nombre": name})
    return name
