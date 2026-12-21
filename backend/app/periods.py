from datetime import date, timedelta

from . import messages
from .dates import LONG_MONTHS, SHORT_MONTHS, short_date
from .domain import CHART_PERIODS, period_gain_pct

RECENT_PERIODS = 12
PUBLIC_POINT_FIELDS = (
    "valor", "invertido", "inicio", "etiqueta", "etiqueta_larga", "etiqueta_actual", "span_texto",
    "periodo", "periodo_cop", "periodo_pct", "aporte", "first", "gap", "actual",
)
GRAINS = tuple(value for value, _ in CHART_PERIODS)
PERIOD_LIMIT = {"week": RECENT_PERIODS, "month": RECENT_PERIODS, "year": None}


def bucket_start(day: date, grain: str) -> date:
    if grain == "year":
        return date(day.year, 1, 1)
    if grain == "month":
        return date(day.year, day.month, 1)
    return day - timedelta(days=day.weekday())


def next_bucket(day: date, grain: str) -> date:
    if grain == "year":
        return date(day.year + 1, 1, 1)
    if grain == "month":
        return date(day.year + day.month // 12, day.month % 12 + 1, 1)
    return day + timedelta(days=7)


def period_labels(grain: str, start: date, fecha: str) -> dict:
    if grain == "year":
        label = long = str(start.year)
        current = f"{start.year} a la fecha"
    elif grain == "month":
        label = f"{SHORT_MONTHS[start.month - 1]} {str(start.year)[2:]}"
        long = f"{LONG_MONTHS[start.month - 1]} de {start.year}"
        current = f"{LONG_MONTHS[start.month - 1].capitalize()} al {int(fecha[8:10])}" if fecha else ""
    else:
        label = short_date(start.isoformat())
        long = f"semana del {label}"
        current = f"Esta semana (desde el {label})"
    return {"etiqueta": label, "etiqueta_larga": long, "etiqueta_actual": current}


def _gap(start: date, grain: str) -> dict:
    return {
        **period_labels(grain, start, ""), "span_texto": "",
        "fecha": "", "valor": 0, "invertido": 0, "aportado_cop": 0, "trm": 0, "inicio": start.isoformat(),
        "periodo": 0, "periodo_cop": 0, "periodo_pct": None, "periodo_cop_pct": None, "aporte": 0,
        "first": False, "gap": True, "span": 0, "actual": False,
    }


def period_summary(rows: list[dict], grain: str, trm: float, today: date) -> list[dict]:
    last_by_bucket: dict[date, dict] = {}
    for row in rows:
        if not last_by_bucket and not row["valor"] and not row["invertido"]:
            continue
        last_by_bucket[bucket_start(date.fromisoformat(row["fecha"][:10]), grain)] = row

    previous = {"usd": 0.0, "cop": 0.0, "invertido": 0.0, "start": None}
    points: list[dict] = []
    for start, row in last_by_bucket.items():
        span = 1
        if points:
            missing = next_bucket(previous["start"], grain)
            while missing < start:
                points.append(_gap(missing, grain))
                span += 1
                missing = next_bucket(missing, grain)
        row_trm = row["trm"] or trm
        gain_usd = row["valor"] - row["invertido"]
        gain_cop = row["valor"] * row_trm - row["aportado_cop"]
        points.append({
            **row,
            **period_labels(grain, start, row["fecha"]),
            "span_texto": messages.periodo_span(grain, span) if span > 1 else "",
            "trm": row_trm,
            "inicio": start.isoformat(),
            "periodo": gain_usd - previous["usd"],
            "periodo_cop": gain_cop - previous["cop"],
            "periodo_pct": period_gain_pct(previous["usd"], gain_usd, row["valor"]),
            "periodo_cop_pct": period_gain_pct(previous["cop"], gain_cop, row["valor"] * row_trm),
            "aporte": row["invertido"] - previous["invertido"],
            "first": not points,
            "gap": False,
            "span": span,
            "actual": False,
        })
        previous = {"usd": gain_usd, "cop": gain_cop, "invertido": row["invertido"], "start": start}

    limit = PERIOD_LIMIT[grain]
    points = points[-limit:] if limit else points
    if points and not points[-1]["gap"] and points[-1]["inicio"] == bucket_start(today, grain).isoformat():
        points[-1]["actual"] = True
    return points
