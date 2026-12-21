import calendar
import datetime as dt
import re

from . import messages, panel_messages
from .domain import MIN_FECHA, STALE_AFTER_DAYS, DomainError

# Colombia has no daylight saving: a fixed offset avoids depending on tzdata in the slim image.
BOGOTA = dt.timezone(dt.timedelta(hours=-5))

_FECHA = re.compile(r"(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?", re.ASCII)


def by_fecha(rows):
    return sorted(rows, key=lambda row: row["fecha"])


# Seconds equal to :00 and a midnight time are dropped so the same instant is always the same text: the
# stored text is what ORDER BY and the not-before check compare.
def normalize_fecha(value: str) -> str:
    match = _FECHA.fullmatch(str(value).strip())
    try:
        if not match:
            raise ValueError
        dt.date.fromisoformat(match[1])
        if match[2]:
            dt.time.fromisoformat(match[2])
    except ValueError:
        raise DomainError(messages.fecha_invalida()) from None
    if match[1] < MIN_FECHA:
        raise DomainError(messages.fecha_antigua(MIN_FECHA))
    time = match[2].removesuffix(":00") if match[2] and len(match[2]) == 8 else match[2]
    return f"{match[1]}T{time}" if time and time != "00:00" else match[1]


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def now_local(now: dt.datetime | None = None) -> str:
    return (now or utc_now()).astimezone(BOGOTA).strftime("%Y-%m-%dT%H:%M")


def today_local(now: dt.datetime | None = None) -> dt.date:
    return (now or utc_now()).astimezone(BOGOTA).date()


def reject_future(fecha: str, now: dt.datetime | None = None) -> str:
    if fecha[:16] > now_local(now):
        raise DomainError(messages.fecha_futura())
    return fecha


def day_of(fecha: str) -> dt.date:
    return dt.date.fromisoformat(fecha[:10])


def add_months(day: dt.date, months: int) -> dt.date:
    year, month = divmod(day.year * 12 + day.month - 1 + months, 12)
    month += 1
    return dt.date(year, month, min(day.day, calendar.monthrange(year, month)[1]))


def range_cutoff(cutoff: tuple[str, int] | None, today: dt.date) -> dt.date | None:
    if cutoff is None:
        return None
    unit, amount = cutoff
    return today - dt.timedelta(days=amount) if unit == "days" else add_months(today, -amount)


SHORT_MONTHS = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
LONG_MONTHS = (
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
)


def short_date(fecha: str) -> str:
    day = day_of(fecha)
    return f"{day.day} {SHORT_MONTHS[day.month - 1]}"


def short_date_year(fecha: str) -> str:
    return f"{short_date(fecha)} {fecha[:4]}"


def short_datetime(fecha: str) -> str:
    time = fecha[11:16]
    return f"{short_date(fecha)}{', ' + time if time else ''}"


def freshness(fecha: str, today: dt.date) -> dict:
    days = (today - day_of(fecha)).days
    return {
        "texto": panel_messages.frescura(days, short_datetime(fecha)),
        "obsoleta": days > STALE_AFTER_DAYS,
    }
