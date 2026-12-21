from datetime import date

from . import panel_messages
from .dates import by_fecha, short_date, short_date_year
from .domain import APORTE, RETIRO, current_price, has_shares, share_pct
from .figures import cop_resolver, cumulative, daily_snapshots, person_figures, resolve_trm, shares_by_person, sum_shares
from .people import active_names, hidden_names, known_names, visible_names
from .rates import is_live_trm
from .periods import GRAINS, PUBLIC_POINT_FIELDS, period_summary
from .withdraw_all import retiro_total_sugerido


def build_participantes(historial, movimientos, log):
    snapshots = daily_snapshots(historial)
    current = snapshots[-1] if snapshots else None
    price = current_price(current)
    fund_value = current["valor_total"] if current else 0
    active, hidden = set(active_names(log)), hidden_names(log)
    shares = shares_by_person(movimientos)
    ranked = sorted(visible_names(log, movimientos), key=lambda name: -max(shares.get(name, 0), 0) if has_shares(shares.get(name, 0)) else 0)
    position = {name: index for index, name in enumerate(ranked)}
    rows = []
    for name in known_names(log, movimientos):
        cuotas = shares.get(name, 0)
        value = cuotas * price
        can_withdraw_all = has_shares(cuotas)
        received, fund_after = retiro_total_sugerido(cuotas, price, fund_value)
        rows.append({
            "nombre": name,
            "activo": name in active,
            "oculto": name in hidden,
            "elegible": name in active and name not in hidden,
            "cuotas": cuotas,
            "valor_actual": value,
            "posicion": position.get(name),
            "retiro_total": {"monto": received, "valor_total_despues": fund_after} if can_withdraw_all else None,
        })
    return rows


def participant_state(movs):
    ordered = by_fecha(movs)
    cuotas = sum_shares(ordered)
    retiros = [m for m in ordered if m["tipo"] == RETIRO]
    estado = "nuevo" if not ordered else "cerrado" if not has_shares(cuotas) else "activo"
    return {
        "estado": estado,
        "aportes": sum(1 for m in ordered if m["tipo"] == APORTE),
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
            "titulo": panel_messages.lado_titulo(side["moneda"], closed),
            "etiqueta_puesto": panel_messages.lado_etiqueta_puesto(closed),
            "etiqueta_ganancia": panel_messages.lado_etiqueta_ganancia(side["ganancia"], closed),
        }
        for side in sides
    ]


def build_panel(name, historial, movimientos, log, trm_sent, today: date):
    trm = resolve_trm(trm_sent, historial)
    snapshots = daily_snapshots(historial)
    cop_of = cop_resolver(snapshots, trm)
    price = current_price(snapshots[-1] if snapshots else None)
    movs = [m for m in movimientos if m["persona"] == name]
    total = sum_shares(movimientos)

    f = person_figures(movs, price, trm, cop_of)
    cuotas, aportes, retiros, value, pct, cop_pct = f["cuotas"], f["aportado"], f["retirado"], f["valor"], f["pct"], f["cop_pct"]
    gain_cop = f["ganancia_cop"]
    cop_invertido = sum(m["monto_cop"] for m in movs if m["tipo"] == APORTE)
    estado = participant_state(movs)

    last = len(snapshots) - 1
    live = is_live_trm(trm_sent)
    rows = [
        {
            "fecha": h["fecha"], "valor": shares * h["precio_cuota"], "invertido": usd, "aportado_cop": cop,
            "trm": trm if live and index == last else h["trm"],
        }
        for index, (h, shares, usd, cop) in enumerate(cumulative(by_fecha(movs), snapshots, cop_of))
    ]
    share = share_pct(cuotas, total)
    return {
        "nombre": name,
        "estado": estado["estado"],
        "etiqueta_estado": panel_messages.estado_etiqueta(estado["estado"]),
        "resumen": panel_messages.panel_resumen(
            estado["estado"], share, estado["aportes"], short_date_year(estado["desde"]) if estado["desde"] else "",
        ),
        "aviso": panel_messages.panel_aviso(estado["estado"], short_date(estado["ultimo_retiro"]) if estado["ultimo_retiro"] else ""),
        "participacion_pct": share,
        "lados": _sides(
            estado["estado"] == "cerrado", value, f["valor_cop"], aportes, retiros, cop_invertido,
            f["ganancia"], gain_cop, pct, cop_pct,
        ),
        "periodos": {
            grain: [{k: point[k] for k in PUBLIC_POINT_FIELDS} for point in period_summary(rows, grain, trm, today)]
            for grain in GRAINS
        },
    }
