from . import labels, panel_messages
from .dates import day_of
from .rates import is_live_trm, latest_positive_trm
from .domain import HIDDEN_SHARE_MIN_PCT, SPARKLINE_MAX_POINTS, current_price, has_shares, share_pct
from .gains import money_gain, returns
from .figures import (
    cop_resolver, cumulative, daily_snapshots, graph_rows, group_by_person, lttb_indices, net, person_figures,
    resolve_trm, sum_shares,
)
from .people import active_names, visible_names


def _thin(series, ts):
    return [series[i] for i in lttb_indices(ts, series, SPARKLINE_MAX_POINTS)]


def _participant(name, movs, snapshots, price, trm, cop_of, share_of, active, ts):
    f = person_figures(movs, price, trm, cop_of)
    series = [shares * h["precio_cuota"] - usd for h, shares, usd, _ in cumulative(movs, snapshots, lambda m: 0)]
    return {
        "nombre": name,
        "cuotas": f["cuotas"],
        "participacion_pct": share_of(f["cuotas"]),
        "valor_actual": f["valor"],
        "valor_cop": f["valor_cop"],
        "ganancia_pct": f["pct"],
        "ganancia_cop_pct": f["cop_pct"],
        "ganancia_monto": f["ganancia"],
        "serie_ganancia": _thin(series, ts),
        "activo": name in active,
    }


def _trm_origin(sent, historial):
    if is_live_trm(sent):
        return "viva"
    return "valuacion" if latest_positive_trm(historial) else "ninguna"


def build_resumen(historial, movimientos, participantes_log, trm_sent=None):
    trm = resolve_trm(trm_sent, historial)
    snapshots = daily_snapshots(historial)
    cop_of = cop_resolver(snapshots, trm)
    ts = [day_of(h["fecha"]).toordinal() for h in snapshots]
    current = snapshots[-1] if snapshots else None
    price = current_price(current)
    value = current["valor_total"] if current else 0.0

    contributed = net(movimientos, lambda m: m["monto"])
    net_cop = net(movimientos, cop_of)
    gain = money_gain(value - contributed, scale=max(value, contributed))
    gain_cop = money_gain(value * trm - net_cop, cop=True, scale=max(value * trm, net_cop))
    pct, cop_pct = returns(movimientos, gain, gain_cop) if current else (0.0, 0.0)
    fund = graph_rows(snapshots, movimientos, trm, is_live_trm(trm_sent))

    total_shares = sum_shares(movimientos)
    share_of = lambda cuotas: share_pct(cuotas, total_shares)
    active = set(active_names(participantes_log))
    by_person = group_by_person(movimientos)
    people = [
        _participant(name, by_person.get(name, []), snapshots, price, trm, cop_of, share_of, active, ts)
        for name in visible_names(participantes_log, movimientos)
    ]
    if not current:
        people = [{**p, "ganancia_pct": 0.0, "ganancia_cop_pct": 0.0} for p in people]
    people = sorted((p for p in people if has_shares(p["cuotas"])), key=lambda p: -p["cuotas"])
    hidden = max(0.0, 100 - sum(p["participacion_pct"] for p in people))
    people = [{key: value for key, value in p.items() if key != "cuotas"} for p in people]

    steps = panel_messages.pasos_configuracion(bool(active), bool(movimientos), current is not None)
    return {
        "tiene_valuacion": current is not None,
        "trm": trm,
        "trm_origen": _trm_origin(trm_sent, historial),
        "valor_total": value,
        "valor_cop": value * trm,
        "precio_cuota": price,
        "aportado": contributed,
        "ganancia": gain if current else 0.0,
        "ganancia_pct": pct,
        "ganancia_cop": gain_cop if current else 0.0,
        "ganancia_cop_pct": cop_pct,
        "series": {
            key: _thin([row[key] for row in fund], ts)
            for key in ("aportado", "ganancia", "ganancia_cop", "precio_cuota")
        },
        "participantes": people,
        "oculto_pct": hidden if hidden > HIDDEN_SHARE_MIN_PCT else 0.0,
        "titulo_pasos": labels.titulo_pasos(len(steps)),
        "pasos": steps,
    }
