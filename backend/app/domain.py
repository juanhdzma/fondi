import unicodedata
from dataclasses import dataclass

from . import messages

# Convertir USD a cuotas con punto flotante deja residuos de ~1e-13: por debajo de esto el
# fondo (o la persona) cuenta como sin cuotas. Sin ella, un fondo vaciado quedaba con 2e-13
# cuotas y el siguiente aporte calculaba precio 0 / 2e-13 = 0 y respondía 400 para siempre.
TOLERANCIA_CUOTAS = 1e-6

PRECIO_BASE = 1.0

# Topes absurdos, no naturales: un valor finito pero enorme desborda a inf al calcular cuotas y deja
# la lectura en 500 sobre un log append-only.
MAX_USD = 1e12
MAX_COP = 1e16
MAX_TRM = 1e9
MAX_CUOTAS = 1e15
TRM_FALLBACK = 1.0

TIPOS = ("aporte", "retiro")
TIPO_LABELS = {"aporte": ("Aporte", "Aportes"), "retiro": ("Retiro", "Retiros")}
ACCIONES = ("agregar", "quitar", "ocultar", "mostrar")
ENUM_COLUMNS = {"tipo": TIPOS, "accion": ACCIONES}

POSITIVE = {"gt": 0}
NON_NEGATIVE = {"ge": 0}
USD_BOUND = {**POSITIVE, "le": MAX_USD}
TRM_BOUND = {**POSITIVE, "le": MAX_TRM}
# Misma tabla para la API (Field) y el import xlsx. `trm` aquí es la del import: la API la exige
# > 0 cuando viene, pero un xlsx viejo puede traer filas con 0.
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
    ("30d", "Últimos 30 días", 30),
    ("3m", "Últimos 3 meses", 91),
    ("6m", "Últimos 6 meses", 182),
    ("1a", "Último año", 365),
)
MOVEMENT_PERIOD_DAYS = {value: days for value, _, days in MOVEMENT_PERIODS}
CHART_PERIODS = (("week", "Semana"), ("month", "Mes"), ("year", "Año"))

HERO_DEFAULT_RANGE = "1M"

# (clave, nombre, corto, etiqueta, frase, corte): el corte es (unidad, cantidad) hacia atrás desde hoy.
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


class DomainError(ValueError):
    pass


def _has_cuotas(cuotas: float) -> bool:
    return cuotas > TOLERANCIA_CUOTAS


def _precio(valor: float, cuotas: float) -> float:
    return valor / cuotas if _has_cuotas(cuotas) else PRECIO_BASE


def check_bound(value: float, column: str) -> None:
    bound = COLUMN_BOUNDS.get(column, {})
    if "gt" in bound and not value > bound["gt"]:
        raise DomainError(messages.must_be_greater(bound["gt"]))
    if "ge" in bound and not value >= bound["ge"]:
        raise DomainError(messages.must_be_at_least(bound["ge"]))
    if "le" in bound and not value <= bound["le"]:
        raise DomainError(messages.must_be_at_most(bound["le"]))


def check_enum(value: str, column: str) -> str:
    if value not in ENUM_COLUMNS[column]:
        raise DomainError(messages.must_be_one_of(ENUM_COLUMNS[column]))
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
        raise DomainError("El valor del fondo después no puede ser menor que el aporte")

    precio_antes = _precio(valor_antes, cuotas_actuales)
    if precio_antes <= 0:
        raise DomainError("No se puede calcular una cuota con valor cero")

    cuotas = monto / precio_antes
    if tipo == "retiro":
        cuotas = -cuotas
    cuotas_nuevas = cuotas_actuales + cuotas
    _validate_cuotas(cuotas, cuotas_nuevas)
    return MovimientoCalculado(precio_antes, cuotas, cuotas_nuevas, _precio(valor_fondo, cuotas_nuevas))


def _validate_cuotas(*cuotas: float) -> None:
    if not all(abs(c) <= MAX_CUOTAS for c in cuotas):
        raise DomainError(messages.cuotas_fuera_de_rango(MAX_CUOTAS))


# Quema exactamente las cuotas de la persona y el monto es lo que recibió de verdad: el precio
# del retiro sale de monto / cuotas y los que se quedan toman valor_fondo / cuotas restantes.
def _retiro_total(monto, valor_fondo, cuotas_actuales, cuotas_persona):
    if not _has_cuotas(cuotas_persona):
        raise DomainError("No tiene cuotas para retirar")
    cuotas_nuevas = cuotas_actuales - cuotas_persona
    if not _has_cuotas(cuotas_nuevas):
        cuotas_nuevas = 0
    return MovimientoCalculado(
        monto / cuotas_persona, -cuotas_persona, cuotas_nuevas, _precio(valor_fondo, cuotas_nuevas),
    )


def validate_retiro_total(tipo: str, retiro_total: bool) -> None:
    if retiro_total and tipo != "retiro":
        raise DomainError("Retiro total solo aplica a un retiro")


# Un retiro por más cuotas de las que la persona tiene la deja en negativo y, al ser el log
# append-only, solo se corrige exportando y reimportando el xlsx.
def validate_saldo(persona: str, cuotas_persona: float, cuotas_movimiento: float) -> None:
    if cuotas_movimiento < 0 and cuotas_persona + cuotas_movimiento < -TOLERANCIA_CUOTAS:
        raise DomainError(
            f"{persona} tiene {cuotas_persona:.4f} cuotas y el retiro pide {-cuotas_movimiento:.4f}"
        )


@dataclass(frozen=True)
class ValuacionCalculada:
    precio_cuota: float
    cuotas_circ: float


# Sin cuotas pero con historial, el "primer registro = $1/cuota" inventaría cuotas sin respaldo.
def calcular_valuacion(valor_total: float, cuotas_circ: float, tiene_historial: bool) -> ValuacionCalculada:
    if not _has_cuotas(cuotas_circ):
        if tiene_historial:
            raise DomainError("No hay cuotas en circulación — registra primero un aporte")
        cuotas_circ = valor_total
    _validate_cuotas(cuotas_circ)
    return ValuacionCalculada(_precio(valor_total, cuotas_circ), cuotas_circ)


def clean_name(value: str) -> str:
    name = value.strip()
    if not name:
        raise DomainError("no puede estar vacío")
    if len(name) > NAME_MAX_LENGTH:
        raise DomainError(f"no puede pasar de {NAME_MAX_LENGTH} caracteres")
    if any(unicodedata.category(c) in ("Cc", "Cf") for c in name):
        raise DomainError("no puede tener caracteres de control")
    return unicodedata.normalize("NFC", name)


# El COP de un aporte es su costo: sin él la ganancia en pesos no se puede calcular.
def validate_aporte_cop(tipo: str, monto_cop: float) -> None:
    if tipo == "aporte" and monto_cop <= 0:
        raise DomainError("Un aporte necesita un monto en COP mayor que 0")


def validate_aporte_conversion(tipo: str, monto_cop: float, trm_dia: float) -> None:
    if tipo == "aporte" and monto_cop <= 0 and trm_dia <= 0:
        raise DomainError(messages.aporte_sin_conversion())


# Los retiros no guardan COP propio: usan la TRM de la valuación que se registra con ellos.
# En un aporte alcanza con uno de los dos datos: el otro se deriva de monto.
def cop_del_movimiento(tipo: str, monto: float, monto_cop: float, trm_dia: float, trm: float) -> tuple[float, float]:
    if tipo == "retiro":
        return monto * trm, trm
    if monto_cop > 0 and trm_dia > 0:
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


def current_price(snapshots: list[dict]) -> float:
    return snapshots[-1]["precio_cuota"] if snapshots else PRECIO_BASE


def period_gain_pct(start_gain: float, end_gain: float, end_value: float):
    gained = end_gain - start_gain
    capital = end_value - gained
    return gained / capital * 100 if capital > 0 else None


def resolve_write_trm(sent: float | None, last: float | None) -> float:
    trm = sent if sent is not None else last
    if trm is None:
        raise DomainError(messages.trm_requerida())
    return trm
