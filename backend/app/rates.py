from . import messages
from .domain import APORTE, DomainError


# With no valuation yet and no rate from the browser, the rate the admin typed for the contribution is the
# only one there is: the first valuation is recorded with it.
def aporte_rate(tipo: str, monto: float, monto_cop: float, trm_dia: float) -> float | None:
    if tipo != APORTE:
        return None
    return trm_dia if trm_dia > 0 else monto_cop / monto if monto_cop > 0 else None


def latest_positive_trm(historial: list[dict]) -> float | None:
    return next((h["trm"] for h in reversed(sorted(historial, key=lambda row: row["fecha"])) if h["trm"] > 0), None)


def is_live_trm(sent: float | None) -> bool:
    return sent is not None and sent > 0


def reference_trm(sent: float | None, last: float | None) -> float | None:
    return sent if is_live_trm(sent) else last


def resolve_write_trm(sent: float | None, last: float | None) -> float:
    trm = reference_trm(sent, last)
    if trm is None:
        raise DomainError(messages.trm_requerida())
    return trm
