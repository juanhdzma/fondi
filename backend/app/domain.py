import unicodedata
from dataclasses import dataclass

from . import messages

# Convertir USD a cuotas con punto flotante deja residuos de ~1e-13: por debajo de esto el
# fondo (o la persona) cuenta como sin cuotas. Sin ella, un fondo vaciado quedaba con 2e-13
# cuotas y el siguiente aporte calculaba precio 0 / 2e-13 = 0 y respondía 400 para siempre.
TOLERANCIA_CUOTAS = 1e-6

PRECIO_BASE = 1

TIPOS = ("aporte", "retiro")
ACCIONES = ("agregar", "quitar", "ocultar", "mostrar")
ENUM_COLUMNS = {"tipo": TIPOS, "accion": ACCIONES}

POSITIVE = {"gt": 0}
NON_NEGATIVE = {"ge": 0}
# Misma tabla para la API (Field) y el import xlsx. `trm` aquí es la del import: la API la exige
# > 0 cuando viene, pero un xlsx viejo puede traer filas con 0.
COLUMN_BOUNDS = {
    "monto": POSITIVE,
    "valor_total": NON_NEGATIVE,
    "precio_cuota": NON_NEGATIVE,
    "trm": NON_NEGATIVE,
    "precio_cuota_dia": NON_NEGATIVE,
    "monto_cop": NON_NEGATIVE,
    "trm_dia": NON_NEGATIVE,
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
    return MovimientoCalculado(precio_antes, cuotas, cuotas_nuevas, _precio(valor_fondo, cuotas_nuevas))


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
    return ValuacionCalculada(_precio(valor_total, cuotas_circ), cuotas_circ)


def clean_name(value: str) -> str:
    name = value.strip()
    if not name:
        raise DomainError("no puede estar vacío")
    if len(name) > NAME_MAX_LENGTH:
        raise DomainError(f"no puede pasar de {NAME_MAX_LENGTH} caracteres")
    if any(unicodedata.category(c) == "Cc" for c in name):
        raise DomainError("no puede tener caracteres de control")
    return name


# El COP de un aporte es su costo: sin él la ganancia en pesos no se puede calcular.
def validate_aporte_cop(tipo: str, monto_cop: float) -> None:
    if tipo == "aporte" and monto_cop <= 0:
        raise DomainError("Un aporte necesita un monto en COP mayor que 0")


# Los retiros no guardan COP propio: usan la TRM de la valuación que se registra con ellos.
def cop_del_movimiento(tipo: str, monto: float, monto_cop: float, trm_dia: float, trm: float) -> tuple[float, float]:
    if tipo == "retiro":
        return monto * trm, trm
    return monto_cop, trm_dia


def build_avisos(movimientos: list[dict], historial: list[dict]) -> list[dict]:
    if not historial:
        return []
    total = sum(m["cuotas"] for m in movimientos)
    ultima = historial[-1]["cuotas_circ"]
    if abs(total - ultima) > AVISO_CUOTAS_DIFERENCIA:
        return [messages.aviso_cuotas_inconsistentes(total, ultima)]
    return []
