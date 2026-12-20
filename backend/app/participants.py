from datetime import date

from .domain import TOLERANCIA_CUOTAS
from .figures import by_fecha, cop_resolver, cumulative, daily_snapshots, net, resolve_trm, returns
from .people import active_names, hidden_names, visible_names
from .periods import GRAINS, period_summary


def _price(snapshots):
    return snapshots[-1]["precio_cuota"] if snapshots else 1.0


def known_names(log, movimientos):
    names = active_names(log)
    seen = set(names)
    for m in movimientos:
        if m["persona"] not in seen:
            seen.add(m["persona"])
            names.append(m["persona"])
    return names


def build_participantes(historial, movimientos, log):
    price = _price(daily_snapshots(historial))
    active, hidden = set(active_names(log)), hidden_names(log)
    ranked = sorted(
        visible_names(log, movimientos),
        key=lambda name: -sum(m["cuotas"] for m in movimientos if m["persona"] == name),
    )
    rows = []
    for name in known_names(log, movimientos):
        cuotas = sum(m["cuotas"] for m in movimientos if m["persona"] == name)
        rows.append({
            "nombre": name,
            "activo": name in active,
            "oculto": name in hidden,
            "cuotas": cuotas,
            "valor_actual": cuotas * price,
            "posicion": ranked.index(name) if name in ranked else None,
        })
    return rows


def participant_state(movs):
    ordered = by_fecha(movs)
    cuotas = sum(m["cuotas"] for m in ordered)
    retiros = [m for m in ordered if m["tipo"] == "retiro"]
    estado = "nuevo" if not ordered else "cerrado" if cuotas <= TOLERANCIA_CUOTAS else "activo"
    return {
        "estado": estado,
        "aportes": sum(1 for m in ordered if m["tipo"] == "aporte"),
        "desde": ordered[0]["fecha"] if ordered else "",
        "ultimo_retiro": retiros[-1]["fecha"] if retiros else "",
    }


def _sides(closed, valor_actual, valor_cop, aportes, retiros, cop_invertido, ganancia_usd, ganancia_cop, pct, cop_pct):
    sides = [{
        "moneda": "usd",
        "arriba": retiros if closed else valor_actual,
        "puesto": aportes if closed else aportes - retiros,
        "ganancia": ganancia_usd,
        "ganancia_pct": pct,
    }]
    if cop_invertido > 0:
        sides.append({
            "moneda": "cop",
            "arriba": cop_invertido + ganancia_cop if closed else valor_cop,
            "puesto": cop_invertido if closed else valor_cop - ganancia_cop,
            "ganancia": ganancia_cop,
            "ganancia_pct": cop_pct,
        })
    return sides


def build_panel(name, historial, movimientos, log, trm_sent, today: date):
    trm = resolve_trm(trm_sent, historial)
    snapshots = daily_snapshots(historial)
    cop_of = cop_resolver({h["fecha"][:10]: h for h in snapshots}, trm)
    price = _price(snapshots)
    movs = [m for m in movimientos if m["persona"] == name]
    total = sum(m["cuotas"] for m in movimientos)

    cuotas = sum(m["cuotas"] for m in movs)
    aportes = sum(m["monto"] for m in movs if m["tipo"] == "aporte")
    retiros = sum(m["monto"] for m in movs if m["tipo"] == "retiro")
    value = cuotas * price
    pct, cop_pct = returns(movs, price, trm)
    gain_cop = value * trm - net(movs, cop_of)
    cop_invertido = sum(m["monto_cop"] for m in movs if m["tipo"] == "aporte")
    estado = participant_state(movs)

    rows = [
        {"fecha": h["fecha"], "valor": shares * h["precio_cuota"], "invertido": usd, "aportado_cop": cop, "trm": h["trm"]}
        for h, shares, usd, cop in cumulative(by_fecha(movs), snapshots, cop_of)
    ]
    return {
        "nombre": name,
        **estado,
        "participacion_pct": max(0, cuotas) / total * 100 if total > 0 else 0.0,
        "cuotas": cuotas,
        "lados": _sides(
            estado["estado"] == "cerrado", value, value * trm, aportes, retiros, cop_invertido,
            value + retiros - aportes, gain_cop, pct, cop_pct,
        ),
        "periodos": {grain: period_summary(rows, grain, trm, today) for grain in GRAINS},
    }
