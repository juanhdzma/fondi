from .dates import day_of, range_cutoff
from .catalog import HERO_RANGES
from .domain import HERO_MAX_LINE_POINTS
from .gains import pct_of, period_gain_pct, returns
from .rates import is_live_trm
from .figures import daily_snapshots, graph_rows, lttb_indices, resolve_trm

POINT_FIELDS = ("fecha", "eje", "ganancia_periodo", "cambio_pct")
DAY_MS = 86_400_000
HALF_DAY_MS = DAY_MS // 2


def range_spot(series, current):
    if len(series) < 2:
        return None
    low, high = min(*series, current), max(*series, current)
    return {"min": low, "max": high, "at": (current - low) / (high - low) * 100 if high > low else 50.0}


def filtered_with_fill(source, cutoff, today):
    if not source:
        return []
    kept = [i for i, row in enumerate(source) if cutoff is None or day_of(row["fecha"]) >= cutoff]
    result = [source[i] for i in kept]
    first = kept[0] if kept else len(source)
    if first > 0:
        result.insert(0, source[first - 1])
    if result and result[-1]["fecha"][:10] < today.isoformat():
        result.append({**result[-1], "fecha": today.isoformat()})
    return result


def _timestamp(point):
    return day_of(point["eje"]).toordinal() * DAY_MS + (0 if point["recortado"] else HALF_DAY_MS)


def downsample(points, budget=HERO_MAX_LINE_POINTS):
    if len(points) <= budget:
        return points
    kept = lttb_indices([_timestamp(p) for p in points], [p["ganancia"] for p in points], budget)
    return [points[i] for i in kept]


def _series(rows, cutoff, today):
    points = []
    for index, row in enumerate(filtered_with_fill(rows, cutoff, today)):
        clamped = index == 0 and cutoff is not None and day_of(row["fecha"]) < cutoff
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
    return points


def build_hero(historial, movimientos, today, trm_sent=None):
    trm = resolve_trm(trm_sent, historial)
    real_trm = is_live_trm(trm_sent)
    snapshots = daily_snapshots(historial)
    rows = graph_rows(snapshots, movimientos, trm, real_trm)
    current = snapshots[-1] if snapshots else None
    ranges = {}
    for hero_range in HERO_RANGES:
        key = hero_range.key
        points = _series(rows, range_cutoff(hero_range.cutoff, today), today)
        base, end = (points[0], points[-1]) if points else (None, None)
        spots = {"usd": None, "cop": None, "trm": None}
        if current:
            spots["usd"] = range_spot([p["valor"] for p in points], current["valor_total"])
            spots["cop"] = range_spot([p["valor"] * p["trm"] for p in points], current["valor_total"] * trm)
            spots["trm"] = range_spot([p["trm"] for p in points], trm) if real_trm else None
        change, change_cop = (end["cambio_pct"], end["cambio_cop_pct"]) if end else (None, None)
        if end and hero_range.cutoff is None and len(points) > 1:
            change, change_cop = returns(movimientos, end["ganancia"], end["ganancia_cop"])
        ranges[key] = {
            "puntos": [{key: point[key] for key in POINT_FIELDS} for point in points],
            "cambio_pct": change,
            "cambio_cop_pct": change_cop,
            "cambio_trm_pct": pct_of(trm - base["trm"], base["trm"]) if real_trm and base and len(points) > 1 else None,
            "spots": spots,
        }
    return {"rangos": ranges}
