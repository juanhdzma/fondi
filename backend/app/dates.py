import datetime as dt
import re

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


def today_local(now: dt.datetime | None = None) -> dt.date:
    return (now or dt.datetime.now(dt.timezone.utc)).astimezone(BOGOTA).date()
