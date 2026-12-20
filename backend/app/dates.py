import datetime as dt
import re

from . import messages
from .config import STALE_AFTER_DAYS
from .domain import DomainError

# Colombia no tiene horario de verano: un offset fijo evita depender de tzdata en la imagen slim.
BOGOTA = dt.timezone(dt.timedelta(hours=-5))

_FECHA = re.compile(r"(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?", re.ASCII)


def normalize_fecha(value: str) -> str:
    match = _FECHA.fullmatch(str(value).strip())
    try:
        if not match:
            raise ValueError
        dt.date.fromisoformat(match[1])
        if match[2]:
            dt.time.fromisoformat(match[2])
    except ValueError:
        raise DomainError("no es una fecha válida; usa AAAA-MM-DD o AAAA-MM-DDTHH:MM") from None
    return f"{match[1]}T{match[2]}" if match[2] else match[1]


def now_local(now: dt.datetime | None = None) -> str:
    return (now or dt.datetime.now(dt.timezone.utc)).astimezone(BOGOTA).strftime("%Y-%m-%dT%H:%M")


def today_local(now: dt.datetime | None = None) -> dt.date:
    return (now or dt.datetime.now(dt.timezone.utc)).astimezone(BOGOTA).date()


SHORT_MONTHS = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
LONG_MONTHS = (
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
)


def short_date(fecha: str) -> str:
    day = dt.date.fromisoformat(fecha[:10])
    return f"{day.day} {SHORT_MONTHS[day.month - 1]}"


def short_date_year(fecha: str) -> str:
    return f"{short_date(fecha)} {fecha[:4]}"


def freshness(fecha: str, today: dt.date) -> dict:
    days = (today - dt.date.fromisoformat(fecha[:10])).days
    time = fecha[11:16]
    return {
        "texto": messages.frescura(days, f"{short_date(fecha)}{', ' + time if time else ''}"),
        "obsoleta": days > STALE_AFTER_DAYS,
    }
