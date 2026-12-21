from . import messages
from .domain import MIN_USD, DomainError, has_shares

# What a total withdrawal pays may differ from shares x price (fees, rounding) but not by much: a stale
# "Retirar todo" amount is the usual cause of a larger gap.
RETIRO_TOTAL_TOLERANCE = 0.10
RETIRO_TOTAL_TOLERANCE_MIN = 1.0


# What a total withdrawal pays and what stays in the fund: one rule for the suggestion and its validation.
def retiro_total_sugerido(cuotas: float, precio: float, valor_fondo: float) -> tuple[float, float]:
    received = round(max(cuotas * precio, MIN_USD), 2)
    return received, max(0.0, round(valor_fondo - received, 2))


def validate_retiro_total_monto(monto: float, cuotas: float, precio: float) -> None:
    if not has_shares(cuotas):
        raise DomainError(messages.sin_cuotas_para_retirar())
    expected = retiro_total_sugerido(cuotas, precio, 0)[0]
    if abs(monto - expected) > max(RETIRO_TOTAL_TOLERANCE_MIN, expected * RETIRO_TOTAL_TOLERANCE):
        raise DomainError(messages.retiro_total_monto_desactualizado(expected, monto))


# The fund value typed after a total withdrawal is what the last valuation leaves once the payout is out:
# a figure from before a newer valuation would be stored as the fund's value in an append-only log.
def validate_retiro_total_valor(monto: float, valor_total: float, valor_vigente: float) -> None:
    expected = max(0, valor_vigente - monto)
    if abs(valor_total - expected) > max(RETIRO_TOTAL_TOLERANCE_MIN, valor_vigente * RETIRO_TOTAL_TOLERANCE):
        raise DomainError(messages.retiro_total_valor_desactualizado(expected, valor_total))
