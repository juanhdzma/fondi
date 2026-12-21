from datetime import date, timedelta

from . import labels, panel_messages
from .dates import LONG_MONTHS, SHORT_MONTHS, add_months, day_of, short_date
from .catalog import CHART_PERIODS
from .gains import money_gain, period_gain_pct

PUBLIC_POINT_FIELDS = (
    "valor", "invertido", "inicio", "etiqueta", "etiqueta_larga", "etiqueta_actual", "span_texto",
    "periodo", "periodo_cop", "periodo_pct", "aporte", "first", "gap", "actual",
)
GRAINS = tuple(period.key for period in CHART_PERIODS)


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
        return add_months(day, 1)
    return day + timedelta(days=7)


def period_labels(grain: str, start: date, fecha: str) -> dict:
    if grain == "year":
        label = long = str(start.year)
        current = labels.year_current(start.year)
    elif grain == "month":
        label = f"{SHORT_MONTHS[start.month - 1]} {str(start.year)[2:]}"
        long = f"{LONG_MONTHS[start.month - 1]} de {start.year}"
        current = labels.month_current(LONG_MONTHS[start.month - 1], int(fecha[8:10])) if fecha else ""
    else:
        label = short_date(start.isoformat())
        long = labels.week_long(label)
        current = labels.week_current(label)
    return {"etiqueta": label, "etiqueta_larga": long, "etiqueta_actual": current}


def _gap(start: date, grain: str) -> dict:
    return {
        **period_labels(grain, start, ""), "span_texto": "",
        "fecha": "", "valor": 0, "invertido": 0, "aportado_cop": 0, "trm": 0, "inicio": start.isoformat(),
        "periodo": 0, "periodo_cop": 0, "periodo_pct": None, "aporte": 0,
        "first": False, "gap": True, "span": 0, "actual": False,
    }


def period_summary(rows: list[dict], grain: str, trm: float, today: date) -> list[dict]:
    last_by_bucket: dict[date, dict] = {}
    for row in rows:
        if not last_by_bucket and not row["valor"] and not row["invertido"]:
            continue
        last_by_bucket[bucket_start(day_of(row["fecha"]), grain)] = row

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
        gain_usd = money_gain(row["valor"] - row["invertido"], scale=max(row["valor"], row["invertido"]))
        gain_cop = money_gain(row["valor"] * row_trm - row["aportado_cop"], cop=True, scale=max(row["valor"] * row_trm, row["aportado_cop"]))
        points.append({
            **row,
            **period_labels(grain, start, row["fecha"]),
            "span_texto": panel_messages.periodo_span(grain, span) if span > 1 else "",
            "trm": row_trm,
            "inicio": start.isoformat(),
            "periodo": gain_usd - previous["usd"],
            "periodo_cop": gain_cop - previous["cop"],
            "periodo_pct": period_gain_pct(previous["usd"], gain_usd, row["valor"]),
            "aporte": row["invertido"] - previous["invertido"],
            "first": not points,
            "gap": False,
            "span": span,
            "actual": False,
        })
        previous = {"usd": gain_usd, "cop": gain_cop, "invertido": row["invertido"], "start": start}

    limit = next(period.limit for period in CHART_PERIODS if period.key == grain)
    points = points[-limit:] if limit else points
    if points and not points[-1]["gap"] and points[-1]["inicio"] == bucket_start(today, grain).isoformat():
        points[-1]["actual"] = True
    return points
