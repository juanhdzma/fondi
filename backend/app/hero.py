import calendar
from datetime import date, timedelta

from .domain import HERO_RANGES
from .figures import cop_resolver, cumulative, daily_snapshots, resolve_trm

MAX_LINE_POINTS = 150
DAY_MS = 86_400_000
HALF_DAY_MS = DAY_MS // 2


def _months_back(today, months):
    year, month = divmod(today.year * 12 + today.month - 1 - months, 12)
    month += 1
    return date(year, month, min(today.day, calendar.monthrange(year, month)[1]))


def range_cutoff(cutoff, today):
    if cutoff is None:
        return None
    unit, amount = cutoff
    return today - timedelta(days=amount) if unit == "days" else _months_back(today, amount)


def _day(fecha):
    return date.fromisoformat(fecha[:10])


def period_gain_pct(start_gain, end_gain, end_value):
    gained = end_gain - start_gain
    capital = end_value - gained
    return gained / capital * 100 if capital > 0 else None


def range_spot(series, today):
    if len(series) < 2:
        return None
    low, high = min(*series, today), max(*series, today)
    return {"min": low, "max": high, "at": (today - low) / (high - low) * 100 if high > low else 50.0}


def graph_rows(snapshots, movimientos, trm):
    days = {h["fecha"][:10]: h for h in snapshots}
    retiros = {m["fecha"] for m in movimientos if m["tipo"] == "retiro"}
    rows = []
    for h, _, usd, cop in cumulative(movimientos, snapshots, cop_resolver(days, trm)):
        row_trm = h["trm"] or trm
        rows.append({
            "fecha": h["fecha"], "valor": h["valor_total"], "aportado": usd, "ganancia": h["valor_total"] - usd,
            "ganancia_cop": h["valor_total"] * row_trm - cop, "trm": row_trm, "precio_cuota": h["precio_cuota"],
        })
    return [row for row in rows if row["fecha"] not in retiros]


def filtered_with_fill(source, cutoff, today):
    if not source:
        return []
    kept = [i for i, row in enumerate(source) if cutoff is None or _day(row["fecha"]) >= cutoff]
    result = [source[i] for i in kept]
    first = kept[0] if kept else len(source)
    if first > 0:
        result.insert(0, source[first - 1])
    if result and result[-1]["fecha"][:10] < today.isoformat():
        result.append({**result[-1], "fecha": today.isoformat()})
    return result


def _timestamp(point):
    return _day(point["eje"]).toordinal() * DAY_MS + (0 if point["recortado"] else HALF_DAY_MS)


def downsample(points, budget=MAX_LINE_POINTS):
    if budget < 3 or len(points) <= budget:
        return points
    ts = [_timestamp(p) for p in points]
    value = [p["ganancia"] for p in points]
    kept = [0]
    size = (len(points) - 2) / (budget - 2)
    previous = 0
    for bucket in range(budget - 2):
        start, end = int(bucket * size) + 1, int((bucket + 1) * size) + 1
        target = list(range(end, min(int((bucket + 2) * size) + 1, len(points) - 1))) or [len(points) - 1]
        avg_ts = sum(ts[i] for i in target) / len(target)
        avg_value = sum(value[i] for i in target) / len(target)
        best, best_area = start, -1
        for i in range(start, end):
            area = abs((ts[previous] - avg_ts) * (value[i] - value[previous]) - (ts[previous] - ts[i]) * (avg_value - value[previous]))
            if area > best_area:
                best, best_area = i, area
        kept.append(best)
        previous = best
    kept.append(len(points) - 1)
    return [points[i] for i in kept]


def _series(rows, cutoff, today):
    points = []
    for index, row in enumerate(filtered_with_fill(rows, cutoff, today)):
        clamped = index == 0 and cutoff is not None and _day(row["fecha"]) < cutoff
        points.append({**row, "eje": cutoff.isoformat() if clamped else row["fecha"][:10], "recortado": clamped})
    points = downsample(points)
    base = points[0] if points else None
    for index, point in enumerate(points):
        point["ganancia_periodo"] = point["ganancia"] - base["ganancia"]
        first = index == 0
        point["cambio_pct"] = None if first else period_gain_pct(base["ganancia"], point["ganancia"], point["valor"])
        point["cambio_cop_pct"] = None if first else period_gain_pct(
            base["ganancia_cop"], point["ganancia_cop"], point["valor"] * point["trm"],
        )
        del point["recortado"]
    return points


def build_hero(historial, movimientos, today, trm_sent=None):
    trm = resolve_trm(trm_sent, historial)
    real_trm = trm_sent is not None and trm_sent > 0
    snapshots = daily_snapshots(historial)
    rows = graph_rows(snapshots, movimientos, trm)
    current = snapshots[-1] if snapshots else None
    ranges = {}
    for key, *_, cutoff in HERO_RANGES:
        points = _series(rows, range_cutoff(cutoff, today), today)
        base, end = (points[0], points[-1]) if points else (None, None)
        spots = {"usd": None, "cop": None, "trm": None}
        if current:
            spots["usd"] = range_spot([p["valor"] for p in points], current["valor_total"])
            spots["cop"] = range_spot([p["valor"] * p["trm"] for p in points], current["valor_total"] * trm)
            spots["trm"] = range_spot([p["trm"] for p in points], trm) if real_trm else None
        ranges[key] = {
            "puntos": points,
            "cambio_pct": end["cambio_pct"] if end else None,
            "cambio_cop_pct": end["cambio_cop_pct"] if end else None,
            "cambio_trm_pct": (trm - base["trm"]) / base["trm"] * 100 if real_trm and base and base["trm"] and len(points) > 1 else None,
            "spots": spots,
        }
    return {"rangos": ranges}
