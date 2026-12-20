from .domain import TOLERANCIA_CUOTAS

OCULTO_MIN_PCT = 0.5
TRM_FALLBACK = 1.0
TRM_MAX = 1e9


def _by_fecha(rows):
    return sorted(rows, key=lambda row: row["fecha"])


def _daily(historial):
    per_day = {}
    for h in _by_fecha(historial):
        per_day[h["fecha"][:10]] = h
    return list(per_day.values())


def resolve_trm(sent, historial):
    if sent is not None and sent > 0:
        return sent
    return next((h["trm"] for h in reversed(_by_fecha(historial)) if h["trm"] > 0), TRM_FALLBACK)


def _active_names(log):
    state = {}
    for p in _by_fecha(log):
        if p["accion"] in ("agregar", "quitar"):
            state[p["nombre"]] = p["accion"]
    return [name for name, accion in state.items() if accion == "agregar"]


def _hidden_names(log):
    hidden = set()
    for p in _by_fecha(log):
        if p["accion"] == "ocultar":
            hidden.add(p["nombre"])
        elif p["accion"] == "mostrar":
            hidden.discard(p["nombre"])
    return hidden


def _visible_names(log, movimientos):
    hidden = _hidden_names(log)
    names = [name for name in _active_names(log) if name not in hidden]
    seen = set(names)
    for m in movimientos:
        if m["persona"] not in seen:
            seen.add(m["persona"])
            names.append(m["persona"])
    return [name for name in names if name not in hidden]


def _signed(m, amount):
    return -amount if m["tipo"] == "retiro" else amount


def _cop_of(days, trm):
    def cop(m):
        if m["monto_cop"] > 0:
            return m["monto_cop"]
        if m["tipo"] == "aporte":
            return 0
        snapshot = days.get(m["fecha"][:10])
        return m["monto"] * ((snapshot and snapshot["trm"]) or trm)
    return cop


def _net(movs, amount_of):
    return sum(_signed(m, amount_of(m)) for m in movs)


def _cumulative(movs, snapshots, cop_of):
    movs = _by_fecha(movs)
    i, shares, usd, cop = 0, 0.0, 0.0, 0.0
    for h in snapshots:
        while i < len(movs) and movs[i]["fecha"] <= h["fecha"]:
            m = movs[i]
            i += 1
            shares += m["cuotas"]
            usd += _signed(m, m["monto"])
            cop += _signed(m, cop_of(m))
        yield h, shares, usd, cop


def _returns(movs, price, trm):
    aportes = [m for m in movs if m["tipo"] == "aporte"]
    cuotas = sum(m["cuotas"] for m in aportes)
    if cuotas <= 0:
        return 0.0, 0.0
    avg_usd = sum(m["monto"] for m in aportes) / cuotas
    avg_cop = sum(m["monto_cop"] for m in aportes) / cuotas
    return (
        (price - avg_usd) / avg_usd * 100 if avg_usd > 0 else 0.0,
        (price * trm - avg_cop) / avg_cop * 100 if avg_cop > 0 else 0.0,
    )


def _participant(name, movimientos, daily, price, trm, share_of, active):
    movs = [m for m in movimientos if m["persona"] == name]
    cuotas = sum(m["cuotas"] for m in movs)
    value = cuotas * price
    pct, cop_pct = _returns(movs, price, trm)
    series = [shares * h["precio_cuota"] - usd for h, shares, usd, _ in _cumulative(movs, daily, lambda m: 0)]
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
    daily = _daily(historial)
    days = {h["fecha"][:10]: h for h in daily}
    cop_of = _cop_of(days, trm)
    current = daily[-1] if daily else None
    price = current["precio_cuota"] if current else 1.0
    value = current["valor_total"] if current else 0.0

    contributed = _net(movimientos, lambda m: m["monto"])
    net_cop = _net(movimientos, cop_of)
    pct, cop_pct = _returns(movimientos, price, trm)
    fund = list(_cumulative(movimientos, daily, cop_of))

    total_shares = sum(m["cuotas"] for m in movimientos)
    share_of = lambda cuotas: max(0, cuotas) / total_shares * 100 if total_shares > 0 else 0.0
    active = set(_active_names(participantes_log))
    people = [
        _participant(name, movimientos, daily, price, trm, share_of, active)
        for name in _visible_names(participantes_log, movimientos)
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
            "precio_cuota": [h["precio_cuota"] for h in daily],
        },
        "participantes": people,
        "oculto_pct": hidden if hidden > OCULTO_MIN_PCT else 0.0,
        "pasos": {"hay_participantes": bool(active), "hay_movimientos": bool(movimientos)},
    }
