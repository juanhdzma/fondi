from .domain import TRM_FALLBACK, latest_positive_trm


def by_fecha(rows):
    return sorted(rows, key=lambda row: row["fecha"])


def daily_snapshots(historial):
    per_day = {}
    for h in by_fecha(historial):
        per_day[h["fecha"][:10]] = h
    return list(per_day.values())


def resolve_trm(sent, historial):
    if sent is not None and sent > 0:
        return sent
    return latest_positive_trm(historial) or TRM_FALLBACK


def group_by_person(movimientos):
    groups = {}
    for m in movimientos:
        groups.setdefault(m["persona"], []).append(m)
    return groups


def shares_by_person(movimientos):
    return {name: sum(m["cuotas"] for m in movs) for name, movs in group_by_person(movimientos).items()}


def signed(m, amount):
    return -amount if m["tipo"] == "retiro" else amount


def cop_resolver(days, trm):
    def cop(m):
        if m["monto_cop"] > 0:
            return m["monto_cop"]
        if m["tipo"] == "aporte":
            return 0
        snapshot = days.get(m["fecha"][:10])
        return m["monto"] * ((snapshot and snapshot["trm"]) or trm)
    return cop


def net(movs, amount_of):
    return sum(signed(m, amount_of(m)) for m in movs)


def cumulative(movs, snapshots, cop_of):
    movs = by_fecha(movs)
    i, shares, usd, cop = 0, 0.0, 0.0, 0.0
    for h in snapshots:
        while i < len(movs) and movs[i]["fecha"] <= h["fecha"]:
            m = movs[i]
            i += 1
            shares += m["cuotas"]
            usd += signed(m, m["monto"])
            cop += signed(m, cop_of(m))
        yield h, shares, usd, cop


def person_totals(movs):
    contributed = sum(m["monto"] for m in movs if m["tipo"] == "aporte")
    withdrawn = sum(m["monto"] for m in movs if m["tipo"] == "retiro")
    return contributed, withdrawn


def returns(movs, price, trm):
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
