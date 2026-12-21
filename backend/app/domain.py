import unicodedata
from dataclasses import dataclass

from . import messages

# Converting USD to shares with floats leaves ~1e-13 residue: below this the fund (or person) counts
# as having no shares. Without it an emptied fund kept 2e-13 shares and the next contribution priced
# 0 / 2e-13 = 0 and answered 400 forever.
TOLERANCIA_CUOTAS = 1e-6

PRECIO_BASE = 1.0

# Absurd caps, not natural ones: a finite but huge value overflows to inf when computing shares and
# leaves reads answering 500 on an append-only log.
MAX_USD = 1e12
MAX_COP = 1e16
MAX_TRM = 1e9
MAX_CUOTAS = 1e15
TRM_FALLBACK = 1.0
COP_COHERENCE_TOLERANCE = 0.01
COP_COHERENCE_MIN = 1.0

TIPOS = ("aporte", "retiro")
TIPO_DEFAULT = "aporte"
TIPO_FLAGS = {
    "aporte": {"requiere_conversion": True, "permite_retiro_total": False, "tono": "pos"},
    "retiro": {"requiere_conversion": False, "permite_retiro_total": True, "tono": "neg"},
}
ACCIONES = ("agregar", "quitar", "ocultar", "mostrar")
ENUM_COLUMNS = {"tipo": TIPOS, "accion": ACCIONES}

POSITIVE = {"gt": 0}
NON_NEGATIVE = {"ge": 0}
USD_BOUND = {**POSITIVE, "le": MAX_USD}
TRM_BOUND = {**POSITIVE, "le": MAX_TRM}
# Same table for the API (Field) and the xlsx import. `trm` here is the import's: the API requires
# > 0 when present, but an old xlsx can carry rows with 0.
COLUMN_BOUNDS = {
    "monto": USD_BOUND,
    "valor_total": {**NON_NEGATIVE, "le": MAX_USD},
    "precio_cuota": {**NON_NEGATIVE, "le": MAX_USD},
    "cuotas_circ": {**NON_NEGATIVE, "le": MAX_CUOTAS},
    "cuotas": {"ge": -MAX_CUOTAS, "le": MAX_CUOTAS},
    "trm": {**NON_NEGATIVE, "le": MAX_TRM},
    "precio_cuota_dia": {**NON_NEGATIVE, "le": MAX_USD},
    "monto_cop": {**NON_NEGATIVE, "le": MAX_COP},
    "trm_dia": {**NON_NEGATIVE, "le": MAX_TRM},
}

MOVEMENT_PERIODS = (
    ("todo", "Todo el historial", None),
    ("30d", "Últimos 30 días", ("days", 30)),
    ("3m", "Últimos 3 meses", ("months", 3)),
    ("6m", "Últimos 6 meses", ("months", 6)),
    ("1a", "Último año", ("months", 12)),
)
MOVEMENT_PERIOD_CUTOFFS = {value: cutoff for value, _, cutoff in MOVEMENT_PERIODS}
MOVEMENT_PERIOD_DEFAULT = "todo"
MOVEMENT_TYPE_ALL = "all"
CHART_PERIODS = (("week", "Semana"), ("month", "Mes"), ("year", "Año"))
CHART_PERIOD_DEFAULT = "month"

HERO_DEFAULT_RANGE = "1M"

# (key, name, short, label, phrase, cutoff): the cutoff is (unit, amount) going back from today.
HERO_RANGES = (
    ("1W", "1 semana", "1S", "1 semana", "En la última semana", ("days", 7)),
    ("2W", "2 semanas", "2S", "2 semanas", "En las últimas 2 semanas", ("days", 14)),
    ("1M", "1 mes", "1M", "1 mes", "En el último mes", ("months", 1)),
    ("3M", "3 meses", "3M", "3 meses", "En los últimos 3 meses", ("months", 3)),
    ("6M", "6 meses", "6M", "6 meses", "En los últimos 6 meses", ("months", 6)),
    ("1A", "1 año", "1A", "1 año", "En el último año", ("months", 12)),
    ("todo", "Todo", "Todo", "todo el período", "Desde el inicio", None),
)

NAME_MAX_LENGTH = 80
AVISO_CUOTAS_DIFERENCIA = 0.01
STALE_AFTER_DAYS = 7
TRM_DESVIACION_AVISO = 0.15
SPARKLINE_MAX_POINTS = 80
HERO_MAX_LINE_POINTS = 150
FUND_CHANGE_NOTICE_PCT = 50.0
HIDDEN_SHARE_MIN_PCT = 0.5
RECENT_PERIODS = 12
PERIOD_LIMIT = {value: (RECENT_PERIODS if value != "year" else None) for value, _ in CHART_PERIODS}


class DomainError(ValueError):
    pass


def has_shares(cuotas: float) -> bool:
    return cuotas > TOLERANCIA_CUOTAS


def _precio(valor: float, cuotas: float) -> float:
    return valor / cuotas if has_shares(cuotas) else PRECIO_BASE


def check_bound(value: float, column: str) -> None:
    bound = COLUMN_BOUNDS.get(column, {})
    if "gt" in bound and not value > bound["gt"]:
        raise DomainError(messages.must_be_greater(bound["gt"]))
    if "ge" in bound and not value >= bound["ge"]:
        raise DomainError(messages.must_be_at_least(bound["ge"]))
    if "le" in bound and not value <= bound["le"]:
        raise DomainError(messages.must_be_at_most(bound["le"]))


def check_enum(value: str, column: str, label: str | None = None) -> str:
    if value not in ENUM_COLUMNS[column]:
        text = messages.must_be_one_of(ENUM_COLUMNS[column])
        raise DomainError(f"{label}: {text}" if label else text)
    return value


CHOICES = {"periodo": ("Período", MOVEMENT_PERIOD_CUTOFFS)}


def check_choice(value: str, name: str) -> str:
    label, options = CHOICES[name]
    if value not in options:
        raise DomainError(f"{label}: {messages.must_be_one_of(options)}")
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

    valor_antes = valor_fondo + monto if tipo == "retiro" else valor_fondo - monto
    if valor_antes < 0:
        raise DomainError(messages.valor_despues_menor())

    precio_antes = _precio(valor_antes, cuotas_actuales)
    if precio_antes <= 0:
        raise DomainError(messages.cuota_valor_cero())

    cuotas = monto / precio_antes
    if tipo == "retiro":
        cuotas = -cuotas
    cuotas_nuevas = cuotas_actuales + cuotas
    _validate_cuotas(cuotas, cuotas_nuevas)
    return MovimientoCalculado(precio_antes, cuotas, cuotas_nuevas, _precio(valor_fondo, cuotas_nuevas))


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
    return MovimientoCalculado(
        monto / cuotas_persona, -cuotas_persona, cuotas_nuevas, _precio(valor_fondo, cuotas_nuevas),
    )


def validate_retiro_total(tipo: str, retiro_total: bool) -> None:
    if retiro_total and tipo != "retiro":
        raise DomainError(messages.retiro_total_solo_retiro())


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
    return ValuacionCalculada(_precio(valor_total, cuotas_circ), cuotas_circ)


# "Latest" is resolved by date: a write dated before the newest record would be counted by the shares
# but ordered before later valuations, leaving the current state inconsistent. An import is exempt.
def validate_not_before(fecha: str, latest: str | None, subject: str) -> None:
    if latest is None:
        return
    older = fecha < latest[:10] if len(fecha) <= 10 else fecha[:16] < latest[:16]
    if older:
        raise DomainError(messages.fecha_anterior(subject, latest))


def clean_name(value: str) -> str:
    name = value.strip()
    if not name:
        raise DomainError(messages.nombre_vacio())
    if len(name) > NAME_MAX_LENGTH:
        raise DomainError(messages.nombre_largo(NAME_MAX_LENGTH))
    if any(unicodedata.category(c) in ("Cc", "Cf") for c in name):
        raise DomainError(messages.nombre_con_control())
    if not name.strip(". "):
        raise DomainError(messages.nombre_solo_puntos())
    return unicodedata.normalize("NFC", name)


# A contribution's COP is its cost: without it the peso gain cannot be computed.
def validate_aporte_cop(tipo: str, monto_cop: float) -> None:
    if tipo == "aporte" and monto_cop <= 0:
        raise DomainError(messages.aporte_sin_cop())


def validate_aporte_conversion(tipo: str, monto_cop: float, trm_dia: float) -> None:
    if tipo == "aporte" and monto_cop <= 0 and trm_dia <= 0:
        raise DomainError(messages.aporte_sin_conversion())


# Withdrawals store no COP of their own: they use the rate of the valuation recorded with them.
# A contribution needs only one of the two values: the other is derived from the amount.
def cop_del_movimiento(tipo: str, monto: float, monto_cop: float, trm_dia: float, trm: float) -> tuple[float, float]:
    if tipo == "retiro":
        return monto * trm, trm
    if monto_cop > 0 and trm_dia > 0:
        if abs(monto_cop - monto * trm_dia) > max(COP_COHERENCE_MIN, monto_cop * COP_COHERENCE_TOLERANCE):
            raise DomainError(messages.conversion_incoherente())
        return monto_cop, trm_dia
    if monto_cop > 0:
        return monto_cop, monto_cop / monto
    return monto * trm_dia, trm_dia


def build_avisos(total_cuotas: float, ultima_cuotas_circ: float | None) -> list[dict]:
    if ultima_cuotas_circ is None:
        return []
    if abs(total_cuotas - ultima_cuotas_circ) > AVISO_CUOTAS_DIFERENCIA:
        return [messages.aviso_cuotas_inconsistentes(total_cuotas, ultima_cuotas_circ)]
    return []


def share_pct(part: float, total: float) -> float:
    return max(0, part) / total * 100 if total > 0 else 0.0


def current_price(snapshot: dict | None) -> float:
    return snapshot["precio_cuota"] if snapshot else PRECIO_BASE


def period_gain_pct(start_gain: float, end_gain: float, end_value: float):
    gained = end_gain - start_gain
    capital = end_value - gained
    return gained / capital * 100 if capital > 0 else None


def latest_positive_trm(historial: list[dict]) -> float | None:
    return next((h["trm"] for h in reversed(sorted(historial, key=lambda row: row["fecha"])) if h["trm"] > 0), None)


def resolve_write_trm(sent: float | None, last: float | None) -> float:
    trm = sent if sent is not None else last
    if trm is None:
        raise DomainError(messages.trm_requerida())
    return trm
