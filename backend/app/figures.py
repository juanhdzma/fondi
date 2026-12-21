from .domain import TRM_FALLBACK, latest_positive_trm


def lttb_indices(ts, values, budget):
    count = len(values)
    if budget < 3 or count <= budget:
        return list(range(count))
    kept = [0]
    size = (count - 2) / (budget - 2)
    previous = 0
    for bucket in range(budget - 2):
        start, end = int(bucket * size) + 1, int((bucket + 1) * size) + 1
        target = list(range(end, min(int((bucket + 2) * size) + 1, count - 1))) or [count - 1]
        avg_ts = sum(ts[i] for i in target) / len(target)
        avg_value = sum(values[i] for i in target) / len(target)
        best, best_area = start, -1
        for i in range(start, end):
            area = abs((ts[previous] - avg_ts) * (values[i] - values[previous]) - (ts[previous] - ts[i]) * (avg_value - values[previous]))
            if area > best_area:
                best, best_area = i, area
        kept.append(best)
        previous = best
    kept.append(count - 1)
    return kept


def by_fecha(rows):
    return sorted(rows, key=lambda row: row["fecha"])


def daily_snapshots(historial):
    per_day = {}
    for h in by_fecha(historial):
        per_day[h["fecha"][:10]] = h
    return list(per_day.values())


def is_live_trm(sent):
    return sent is not None and sent > 0


def resolve_trm(sent, historial):
    if is_live_trm(sent):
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


def cop_resolver(snapshots, trm):
    days = {h["fecha"][:10]: h for h in snapshots}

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


def graph_rows(snapshots, movimientos, trm, live=False):
    rows = []
    last = len(snapshots) - 1
    for index, (h, _, usd, cop) in enumerate(cumulative(movimientos, snapshots, cop_resolver(snapshots, trm))):
        row_trm = trm if live and index == last else h["trm"] or trm
        rows.append({
            "fecha": h["fecha"], "valor": h["valor_total"], "aportado": usd, "ganancia": h["valor_total"] - usd,
            "ganancia_cop": h["valor_total"] * row_trm - cop, "trm": row_trm, "precio_cuota": h["precio_cuota"],
        })
    return rows


def person_totals(movs):
    contributed = sum(m["monto"] for m in movs if m["tipo"] == "aporte")
    withdrawn = sum(m["monto"] for m in movs if m["tipo"] == "retiro")
    return contributed, withdrawn


def person_figures(movs, price, trm):
    cuotas = sum(m["cuotas"] for m in movs)
    value = cuotas * price
    contributed, withdrawn = person_totals(movs)
    pct, cop_pct = returns(movs, price, trm)
    return {
        "cuotas": cuotas, "valor": value, "valor_cop": value * trm, "aportado": contributed, "retirado": withdrawn,
        "ganancia": value + withdrawn - contributed, "pct": pct, "cop_pct": cop_pct,
    }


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
