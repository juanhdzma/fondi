import math

from .domain import APORTE

GAIN_NOISE_USD = 1e-9
GAIN_NOISE_COP = 1e-6


# Gains are differences of large floats: the residue (~1e-13) must not decide a sign, a label or a percentage.
def money_gain(value: float, cop: bool = False) -> float:
    return 0.0 if abs(value) < (GAIN_NOISE_COP if cop else GAIN_NOISE_USD) else value


def pct_of(gain: float, capital: float, default: float | None = None):
    pct = gain / capital * 100 if capital > 0 else default
    return pct if pct is None or math.isfinite(pct) else default


def period_gain_pct(start_gain: float, end_gain: float, end_value: float):
    gained = end_gain - start_gain
    return pct_of(gained, end_value - gained)


# Gain over everything contributed, so its sign always matches the gain; the whole-history figure.
def returns(movs: list[dict], gain: float, gain_cop: float) -> tuple[float, float]:
    aportes = [m for m in movs if m["tipo"] == APORTE]
    capital, capital_cop = sum(m["monto"] for m in aportes), sum(m["monto_cop"] for m in aportes)
    return pct_of(gain, capital) or 0.0, pct_of(gain_cop, capital_cop) or 0.0
