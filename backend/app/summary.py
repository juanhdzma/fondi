from datetime import date

from . import labels, messages
from .config import SPARKLINE_MAX_POINTS
from .domain import current_price, has_shares, share_pct
from .figures import (
    cop_resolver, cumulative, daily_snapshots, group_by_person, lttb_indices, net, person_totals, resolve_trm, returns,
)
from .people import active_names, visible_names

OCULTO_MIN_PCT = 0.5


def _thin(series, ts):
    return [series[i] for i in lttb_indices(ts, series, SPARKLINE_MAX_POINTS)]


def _participant(name, movs, snapshots, price, trm, share_of, active, ts):
    cuotas = sum(m["cuotas"] for m in movs)
    value = cuotas * price
    pct, cop_pct = returns(movs, price, trm)
    series = [shares * h["precio_cuota"] - usd for h, shares, usd, _ in cumulative(movs, snapshots, lambda m: 0)]
    contributed, withdrawn = person_totals(movs)
    return {
        "nombre": name,
        "cuotas": cuotas,
        "participacion_pct": share_of(cuotas),
        "valor_actual": value,
        "valor_cop": value * trm,
        "ganancia_pct": pct,
        "ganancia_cop_pct": cop_pct,
        "ganancia_monto": value + withdrawn - contributed,
        "serie_ganancia": _thin(series, ts),
        "activo": name in active,
    }


def build_resumen(historial, movimientos, participantes_log, trm_sent=None):
    trm = resolve_trm(trm_sent, historial)
    snapshots = daily_snapshots(historial)
    days = {h["fecha"][:10]: h for h in snapshots}
    cop_of = cop_resolver(days, trm)
    ts = [date.fromisoformat(h["fecha"][:10]).toordinal() for h in snapshots]
    current = snapshots[-1] if snapshots else None
    price = current_price(current)
    value = current["valor_total"] if current else 0.0

    contributed = net(movimientos, lambda m: m["monto"])
    net_cop = net(movimientos, cop_of)
    pct, cop_pct = returns(movimientos, price, trm)
    fund = list(cumulative(movimientos, snapshots, cop_of))

    total_shares = sum(m["cuotas"] for m in movimientos)
    share_of = lambda cuotas: share_pct(cuotas, total_shares)
    active = set(active_names(participantes_log))
    by_person = group_by_person(movimientos)
    people = [
        _participant(name, by_person.get(name, []), snapshots, price, trm, share_of, active, ts)
        for name in visible_names(participantes_log, movimientos)
    ]
    people = sorted((p for p in people if has_shares(p["cuotas"])), key=lambda p: -p["cuotas"])
    hidden = max(0.0, 100 - sum(p["participacion_pct"] for p in people))
    people = [{key: value for key, value in p.items() if key != "cuotas"} for p in people]

    steps = messages.pasos_configuracion(bool(active), bool(movimientos), current is not None)
    return {
        "tiene_valuacion": current is not None,
        "valor_total": value,
        "valor_cop": value * trm,
        "precio_cuota": price,
        "aportado": contributed,
        "ganancia": value - contributed if current else 0.0,
        "ganancia_pct": pct,
        "ganancia_cop": value * trm - net_cop if current else 0.0,
        "ganancia_cop_pct": cop_pct,
        "series": {
            "aportado": _thin([usd for _, _, usd, _ in fund], ts),
            "ganancia": _thin([h["valor_total"] - usd for h, _, usd, _ in fund], ts),
            "ganancia_cop": _thin([h["valor_total"] * (h["trm"] or trm) - cop for h, _, _, cop in fund], ts),
            "precio_cuota": _thin([h["precio_cuota"] for h in snapshots], ts),
        },
        "participantes": people,
        "oculto_pct": hidden if hidden > OCULTO_MIN_PCT else 0.0,
        "titulo_pasos": labels.titulo_pasos(len(steps)),
        "pasos": steps,
    }
