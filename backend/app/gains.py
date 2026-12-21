import math

from .domain import APORTE

GAIN_NOISE_USD = 1e-9
GAIN_NOISE_COP = 1e-6
GAIN_NOISE_RELATIVE = 1e-12


# Gains are differences of large floats: the residue (~1e-13, growing with the magnitude of the operands, `scale`)
# must not decide a sign, a label or a percentage.
def money_gain(value: float, cop: bool = False, scale: float = 0.0) -> float:
    floor = max(GAIN_NOISE_COP if cop else GAIN_NOISE_USD, abs(scale) * GAIN_NOISE_RELATIVE)
    return 0.0 if abs(value) < floor else value


def pct_of(gain: float, capital: float, default: float | None = None):
    pct = gain / capital * 100 if capital > 0 else default
    return pct if pct is None or math.isfinite(pct) else default


def period_gain_pct(start_gain: float, end_gain: float, end_value: float):
    gained = end_gain - start_gain
    capital = end_value - gained
    if capital <= max(GAIN_NOISE_USD, abs(end_value) * GAIN_NOISE_RELATIVE):
        return None
    return pct_of(gained, capital)


# Gain over everything contributed, so its sign always matches the gain; the whole-history figure.
def returns(movs: list[dict], gain: float, gain_cop: float) -> tuple[float, float]:
    aportes = [m for m in movs if m["tipo"] == APORTE]
    capital, capital_cop = sum(m["monto"] for m in aportes), sum(m["monto_cop"] for m in aportes)
    return pct_of(gain, capital) or 0.0, pct_of(gain_cop, capital_cop) or 0.0
