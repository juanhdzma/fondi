from datetime import date

from . import messages
from .dates import short_date, short_date_year
from .domain import TOLERANCIA_CUOTAS, current_price, share_pct
from .figures import shares_by_person, by_fecha, cop_resolver, cumulative, daily_snapshots, net, resolve_trm, returns
from .people import active_names, hidden_names, visible_names
from .periods import GRAINS, UNREAD_FIELDS, period_summary


def known_names(log, movimientos):
    names = active_names(log)
    seen = set(names)
    for m in movimientos:
        if m["persona"] not in seen:
            seen.add(m["persona"])
            names.append(m["persona"])
    return names


def build_participantes(historial, movimientos, log):
    snapshots = daily_snapshots(historial)
    price = current_price(snapshots)
    fund_value = snapshots[-1]["valor_total"] if snapshots else 0
    active, hidden = set(active_names(log)), hidden_names(log)
    shares = shares_by_person(movimientos)
    ranked = sorted(visible_names(log, movimientos), key=lambda name: -shares.get(name, 0))
    position = {name: index for index, name in enumerate(ranked)}
    rows = []
    for name in known_names(log, movimientos):
        cuotas = shares.get(name, 0)
        value = cuotas * price
        can_withdraw_all = cuotas > TOLERANCIA_CUOTAS
        rows.append({
            "nombre": name,
            "activo": name in active,
            "oculto": name in hidden,
            "elegible": name in active and name not in hidden,
            "cuotas": cuotas,
            "valor_actual": value,
            "posicion": position.get(name),
            "retiro_total": {"monto": value, "valor_total_despues": max(0, fund_value - value)} if can_withdraw_all else None,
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
    return [
        {
            **side,
            "titulo": messages.lado_titulo(side["moneda"], closed),
            "etiqueta_puesto": messages.lado_etiqueta_puesto(closed),
            "etiqueta_ganancia": messages.lado_etiqueta_ganancia(side["ganancia"], closed),
        }
        for side in sides
    ]


def build_panel(name, historial, movimientos, log, trm_sent, today: date):
    trm = resolve_trm(trm_sent, historial)
    snapshots = daily_snapshots(historial)
    cop_of = cop_resolver({h["fecha"][:10]: h for h in snapshots}, trm)
    price = current_price(snapshots)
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
    share = share_pct(cuotas, total)
    return {
        "nombre": name,
        **estado,
        "etiqueta_estado": "Activo" if estado["estado"] == "activo" else "Inactivo",
        "resumen": messages.panel_resumen(
            estado["estado"], share, estado["aportes"], short_date_year(estado["desde"]) if estado["desde"] else "",
        ),
        "aviso": messages.panel_aviso(estado["estado"], short_date(estado["ultimo_retiro"]) if estado["ultimo_retiro"] else ""),
        "participacion_pct": share,
        "cuotas": cuotas,
        "lados": _sides(
            estado["estado"] == "cerrado", value, value * trm, aportes, retiros, cop_invertido,
            value + retiros - aportes, gain_cop, pct, cop_pct,
        ),
        "periodos": {
            grain: [{k: v for k, v in point.items() if k not in UNREAD_FIELDS} for point in period_summary(rows, grain, trm, today)]
            for grain in GRAINS
        },
    }
