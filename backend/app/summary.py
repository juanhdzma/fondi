from .domain import TOLERANCIA_CUOTAS
from .figures import TRM_MAX, cop_resolver, cumulative, daily_snapshots, net, resolve_trm, returns
from .people import active_names, visible_names

OCULTO_MIN_PCT = 0.5


def _participant(name, movimientos, snapshots, price, trm, share_of, active):
    movs = [m for m in movimientos if m["persona"] == name]
    cuotas = sum(m["cuotas"] for m in movs)
    value = cuotas * price
    pct, cop_pct = returns(movs, price, trm)
    series = [shares * h["precio_cuota"] - usd for h, shares, usd, _ in cumulative(movs, snapshots, lambda m: 0)]
    withdrawn = sum(m["monto"] for m in movs if m["tipo"] == "retiro")
    contributed = sum(m["monto"] for m in movs if m["tipo"] == "aporte")
    return {
        "nombre": name,
        "cuotas": cuotas,
        "participacion_pct": share_of(cuotas),
        "valor_actual": value,
        "valor_cop": value * trm,
        "ganancia_pct": pct,
        "ganancia_cop_pct": cop_pct,
        "ganancia_monto": value + withdrawn - contributed,
        "serie_ganancia": series,
        "activo": name in active,
    }


def build_resumen(historial, movimientos, participantes_log, trm_sent=None):
    trm = resolve_trm(trm_sent, historial)
    snapshots = daily_snapshots(historial)
    days = {h["fecha"][:10]: h for h in snapshots}
    cop_of = cop_resolver(days, trm)
    current = snapshots[-1] if snapshots else None
    price = current["precio_cuota"] if current else 1.0
    value = current["valor_total"] if current else 0.0

    contributed = net(movimientos, lambda m: m["monto"])
    net_cop = net(movimientos, cop_of)
    pct, cop_pct = returns(movimientos, price, trm)
    fund = list(cumulative(movimientos, snapshots, cop_of))

    total_shares = sum(m["cuotas"] for m in movimientos)
    share_of = lambda cuotas: max(0, cuotas) / total_shares * 100 if total_shares > 0 else 0.0
    active = set(active_names(participantes_log))
    people = [
        _participant(name, movimientos, snapshots, price, trm, share_of, active)
        for name in visible_names(participantes_log, movimientos)
    ]
    people = sorted((p for p in people if p["cuotas"] > TOLERANCIA_CUOTAS), key=lambda p: -p["cuotas"])
    hidden = max(0.0, 100 - sum(p["participacion_pct"] for p in people))

    return {
        "trm": trm,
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
            "aportado": [usd for _, _, usd, _ in fund],
            "ganancia": [h["valor_total"] - usd for h, _, usd, _ in fund],
            "ganancia_cop": [h["valor_total"] * (h["trm"] or trm) - cop for h, _, _, cop in fund],
            "precio_cuota": [h["precio_cuota"] for h in snapshots],
        },
        "participantes": people,
        "oculto_pct": hidden if hidden > OCULTO_MIN_PCT else 0.0,
        "pasos": {"hay_participantes": bool(active), "hay_movimientos": bool(movimientos)},
    }
