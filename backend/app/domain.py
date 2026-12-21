import math
import unicodedata
from dataclasses import dataclass

from . import labels, messages

# Converting USD to shares with floats leaves ~1e-13 residue: below this the fund (or person) counts
# as having no shares. Without it an emptied fund kept 2e-13 shares and the next contribution priced
# 0 / 2e-13 = 0 and answered 400 forever.
TOLERANCIA_CUOTAS = 1e-6

PRECIO_BASE = 1.0

# Absurd caps, not natural ones: a finite but huge value overflows to inf when computing shares and
# leaves reads answering 500 on an append-only log.
MIN_USD = 0.01
MAX_USD = 1e12
MAX_COP = 1e16
MAX_TRM = 1e9
MAX_CUOTAS = 1e15
TRM_FALLBACK = 1.0
MIN_FECHA = "2000-01-01"
COP_COHERENCE_TOLERANCE = 0.01
COP_COHERENCE_MIN = 1.0
# What a total withdrawal pays may differ from shares x price (fees, rounding) but not by much: a stale
# "Retirar todo" amount is the usual cause of a larger gap.
RETIRO_TOTAL_TOLERANCE = 0.10
RETIRO_TOTAL_TOLERANCE_MIN = 1.0

APORTE, RETIRO = "aporte", "retiro"
AGREGAR, QUITAR, OCULTAR, MOSTRAR = "agregar", "quitar", "ocultar", "mostrar"
TIPOS = (APORTE, RETIRO)
TIPO_DEFAULT = APORTE
TIPO_FLAGS = {
    APORTE: {"requiere_conversion": True, "permite_retiro_total": False, "tono": "pos"},
    RETIRO: {"requiere_conversion": False, "permite_retiro_total": True, "tono": "neg"},
}
ACCIONES = (AGREGAR, QUITAR, OCULTAR, MOSTRAR)
ENUM_COLUMNS = {"tipo": TIPOS, "accion": ACCIONES}

POSITIVE = {"gt": 0}
NON_NEGATIVE = {"ge": 0}
AMOUNT_BOUND = {"ge": MIN_USD, "le": MAX_USD}
TRM_BOUND = {**POSITIVE, "le": MAX_TRM}
# Same table for the API (Field) and the xlsx import. `trm` here is the import's: the API requires
# > 0 when present, but an old xlsx can carry rows with 0.
COLUMN_BOUNDS = {
    "monto": AMOUNT_BOUND,
    "valor_total": {**NON_NEGATIVE, "le": MAX_USD},
    "precio_cuota": {**NON_NEGATIVE, "le": MAX_USD},
    "cuotas_circ": {**NON_NEGATIVE, "le": MAX_CUOTAS},
    "cuotas": {"ge": -MAX_CUOTAS, "le": MAX_CUOTAS},
    "trm": {**NON_NEGATIVE, "le": MAX_TRM},
    "precio_cuota_dia": {**NON_NEGATIVE, "le": MAX_USD},
    "monto_cop": {**NON_NEGATIVE, "le": MAX_COP},
    "trm_dia": {**NON_NEGATIVE, "le": MAX_TRM},
}

GAIN_NOISE_USD = 1e-9
GAIN_NOISE_COP = 1e-6
NAME_MAX_LENGTH = 80
AVISO_CUOTAS_DIFERENCIA = 0.01
STALE_AFTER_DAYS = 7
TRM_DESVIACION_AVISO = 0.15
SPARKLINE_MAX_POINTS = 80
HERO_MAX_LINE_POINTS = 150
FUND_CHANGE_NOTICE_PCT = 50.0
HIDDEN_SHARE_MIN_PCT = 0.5


class DomainError(ValueError):
    pass


def has_shares(cuotas: float) -> bool:
    return cuotas > TOLERANCIA_CUOTAS


def _precio(valor: float, cuotas: float) -> float:
    return valor / cuotas if has_shares(cuotas) else PRECIO_BASE


def check_bound(value: float, column: str) -> None:
    bound = COLUMN_BOUNDS.get(column, {})
    if "ge" in bound and not value >= bound["ge"]:
        raise DomainError(messages.must_be_at_least(bound["ge"]))
    if "le" in bound and not value <= bound["le"]:
        raise DomainError(messages.must_be_at_most(bound["le"]))


def check_enum(value: str, column: str, label: str | None = None) -> str:
    if value not in ENUM_COLUMNS[column]:
        text = messages.must_be_one_of(ENUM_COLUMNS[column])
        raise DomainError(f"{label}: {text}" if label else text)
    return value


@dataclass(frozen=True)
class MovimientoCalculado:
    precio_antes: float
    cuotas: float
    cuotas_nuevas: float
    precio_despues: float


def calcular_movimiento(
    tipo: str, monto: float, valor_fondo: float, cuotas_actuales: float, cuotas_retiro_total: float | None = None,
) -> MovimientoCalculado:
    validate_retiro_total(tipo, cuotas_retiro_total is not None)
    if cuotas_retiro_total is not None:
        return _retiro_total(monto, valor_fondo, cuotas_actuales, cuotas_retiro_total)

    valor_antes = valor_fondo + monto if tipo == RETIRO else valor_fondo - monto
    if valor_antes < 0:
        raise DomainError(messages.valor_despues_menor())

    precio_antes = _precio(valor_antes, cuotas_actuales)
    if precio_antes <= 0:
        raise DomainError(messages.cuota_valor_cero())

    cuotas = monto / precio_antes
    if tipo == RETIRO:
        cuotas = -cuotas
    cuotas_nuevas = cuotas_actuales + cuotas
    _validate_cuotas(cuotas, cuotas_nuevas)
    return _with_prices(precio_antes, cuotas, cuotas_nuevas, valor_fondo)


# The share price is derived (value / shares): with dust shares a valid value gives an absurd price that the
# import would then refuse in this very export.
def _with_prices(precio_antes: float, cuotas: float, cuotas_nuevas: float, valor_fondo: float) -> MovimientoCalculado:
    precio_despues = _precio(valor_fondo, cuotas_nuevas)
    _check_derived(precio_antes, "precio_cuota_dia")
    _check_derived(precio_despues, "precio_cuota")
    return MovimientoCalculado(precio_antes, cuotas, cuotas_nuevas, precio_despues)


def _validate_cuotas(*cuotas: float) -> None:
    if not all(abs(c) <= MAX_CUOTAS for c in cuotas):
        raise DomainError(messages.cuotas_fuera_de_rango(MAX_CUOTAS))


# Burns exactly the person's shares and the amount is what they really received: the withdrawal
# price is amount / shares and those who stay take fund value / remaining shares.
def _retiro_total(monto, valor_fondo, cuotas_actuales, cuotas_persona):
    if not has_shares(cuotas_persona):
        raise DomainError(messages.sin_cuotas_para_retirar())
    cuotas_nuevas = cuotas_actuales - cuotas_persona
    if not has_shares(cuotas_nuevas):
        cuotas_nuevas = 0
    return _with_prices(monto / cuotas_persona, -cuotas_persona, cuotas_nuevas, valor_fondo)


def _flag(tipo: str, flag: str) -> bool:
    return TIPO_FLAGS.get(tipo, {}).get(flag, False)


def validate_retiro_total(tipo: str, retiro_total: bool) -> None:
    if retiro_total and not _flag(tipo, "permite_retiro_total"):
        raise DomainError(messages.retiro_total_solo_retiro())


def validate_retiro_total_monto(monto: float, cuotas: float, precio: float) -> None:
    expected = cuotas * precio
    if abs(monto - expected) > max(RETIRO_TOTAL_TOLERANCE_MIN, expected * RETIRO_TOTAL_TOLERANCE):
        raise DomainError(messages.retiro_total_monto_desactualizado(expected, monto))


# A withdrawal for more shares than the person holds leaves them negative and, the log being
# append-only, it can only be fixed by exporting and re-importing the xlsx.
def validate_saldo(persona: str, cuotas_persona: float, cuotas_movimiento: float) -> None:
    if cuotas_movimiento < 0 and cuotas_persona + cuotas_movimiento < -TOLERANCIA_CUOTAS:
        raise DomainError(messages.saldo_insuficiente(persona, cuotas_persona, -cuotas_movimiento))


@dataclass(frozen=True)
class ValuacionCalculada:
    precio_cuota: float
    cuotas_circ: float


# A valuation prices existing shares: with none, "value = shares" would invent unbacked ones. The first
# contribution already records the first valuation.
def calcular_valuacion(valor_total: float, cuotas_circ: float) -> ValuacionCalculada:
    if not has_shares(cuotas_circ):
        raise DomainError(messages.sin_cuotas_en_circulacion())
    _validate_cuotas(cuotas_circ)
    price = _precio(valor_total, cuotas_circ)
    _check_derived(price, "precio_cuota")
    return ValuacionCalculada(price, cuotas_circ)


# "Latest" is resolved by the stored text (ORDER BY fecha, id): a write that sorts before the newest
# record would be counted by the shares but ordered before it, leaving the current state inconsistent.
# An import is exempt.
def validate_not_before(fecha: str, latest: str | None, subject: str, shown: str) -> None:
    if latest is not None and fecha < latest.removesuffix("T00:00"):
        raise DomainError(messages.fecha_anterior(subject, shown))


def clean_name(value: str) -> str:
    name = value.strip()
    if not name:
        raise DomainError(messages.nombre_vacio())
    if len(name) > NAME_MAX_LENGTH:
        raise DomainError(messages.nombre_largo(NAME_MAX_LENGTH))
    if any(unicodedata.category(c) in ("Cc", "Cf", "Cs") for c in name):
        raise DomainError(messages.nombre_con_control())
    if not any(c not in ". " and not unicodedata.category(c).startswith("M") for c in name):
        raise DomainError(messages.nombre_solo_puntos())
    return unicodedata.normalize("NFC", name)


# The import loads history as-is, but a row whose sign contradicts its type is not a negative balance:
# it is a typo that would unbalance every share figure.
def validate_cuotas_sign(tipo: str, cuotas: float) -> None:
    if (tipo == APORTE and cuotas < 0) or (tipo == RETIRO and cuotas > 0):
        raise DomainError(messages.cuotas_con_signo_contrario(tipo))


# A contribution's COP is its cost: without it the peso gain cannot be computed.
def validate_aporte_cop(tipo: str, monto_cop: float) -> None:
    if _flag(tipo, "requiere_conversion") and monto_cop <= 0:
        raise DomainError(messages.aporte_sin_cop())


def validate_aporte_conversion(tipo: str, monto_cop: float, trm_dia: float) -> None:
    if _flag(tipo, "requiere_conversion") and monto_cop <= 0 and trm_dia <= 0:
        raise DomainError(messages.aporte_sin_conversion())


# Withdrawals store no COP of their own: they use the rate of the valuation recorded with them.
# A contribution needs only one of the two values: the other is derived from the amount.
def cop_del_movimiento(tipo: str, monto: float, monto_cop: float, trm_dia: float, trm: float) -> tuple[float, float]:
    cop, rate = _cop_and_rate(tipo, monto, monto_cop, trm_dia, trm)
    _check_derived(cop, "monto_cop")
    _check_derived(rate, "trm_dia")
    return cop, rate


def _check_derived(value: float, column: str) -> None:
    try:
        check_bound(value, column)
    except DomainError as error:
        raise DomainError(f"{labels.FIELD_LABELS[column]}: {error}") from None


def _cop_and_rate(tipo: str, monto: float, monto_cop: float, trm_dia: float, trm: float) -> tuple[float, float]:
    if tipo == RETIRO:
        return monto * trm, trm
    if monto_cop > 0 and trm_dia > 0:
        if abs(monto_cop - monto * trm_dia) > max(COP_COHERENCE_MIN, monto_cop * COP_COHERENCE_TOLERANCE):
            raise DomainError(messages.conversion_incoherente())
        return monto_cop, trm_dia
    if monto_cop > 0:
        return monto_cop, monto_cop / monto
    return monto * trm_dia, trm_dia


def build_avisos(total_cuotas: float, ultima_cuotas_circ: float | None) -> list[dict]:
    ultima = ultima_cuotas_circ or 0.0
    if abs(total_cuotas - ultima) > AVISO_CUOTAS_DIFERENCIA:
        return [messages.aviso_cuotas_inconsistentes(total_cuotas, ultima)]
    return []


def share_pct(part: float, total: float) -> float:
    return max(0, part) / total * 100 if has_shares(total) and has_shares(part) else 0.0


def current_price(snapshot: dict | None) -> float:
    return snapshot["precio_cuota"] if snapshot else PRECIO_BASE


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
