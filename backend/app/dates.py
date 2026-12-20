import datetime as dt
import re

from .domain import DomainError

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
