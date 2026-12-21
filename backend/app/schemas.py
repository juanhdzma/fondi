from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from .dates import normalize_fecha, now_local, reject_future
from .domain import (
    COLUMN_BOUNDS, ENUM_COLUMNS, TRM_BOUND, USD_BOUND, clean_name, validate_aporte_conversion, validate_retiro_total,
)

Fecha = Annotated[str, AfterValidator(normalize_fecha), AfterValidator(reject_future)]


# Pydantic pasa los datos validados a un default_factory con un parámetro: now_local(now=None) los recibiría.
def _now() -> str:
    return now_local()


Name = Annotated[str, AfterValidator(clean_name)]

# `inf` pasa cualquier gt/ge y `nan` no tiene constraint: un monto infinito se guardaba con 201
# y /api/all respondía 500 para siempre (json no serializa inf) sobre un log append-only.
STRICT_FINITE = ConfigDict(allow_inf_nan=False, extra="forbid")

TRM_DESCRIPTION = "TRM del fondo. Si falta, se usa la de la última valuación guardada."


class FondoMovimiento(BaseModel):
    model_config = STRICT_FINITE

    # ge=0 y no gt=0: un retiro total deja el fondo en 0 con 0 cuotas, y eso es válido.
    valor_total: float = Field(**COLUMN_BOUNDS["valor_total"])
    trm: float | None = Field(default=None, **TRM_BOUND, description=TRM_DESCRIPTION)


class Fondo(BaseModel):
    model_config = STRICT_FINITE

    fecha: Fecha = Field(default_factory=_now, description="Si falta, se usa la hora actual de Colombia.")
    valor_total: float = Field(**USD_BOUND)
    trm: float | None = Field(default=None, **TRM_BOUND, description=TRM_DESCRIPTION)


class Movimiento(BaseModel):
    model_config = STRICT_FINITE

    fecha: Fecha = Field(default_factory=_now, description="Si falta, se usa la hora actual de Colombia.")
    persona: Name
    tipo: Literal[*ENUM_COLUMNS["tipo"]]
    monto: float = Field(
        **COLUMN_BOUNDS["monto"],
        description="USD del movimiento. Con retiro_total=true es lo que la persona recibió; si no, lo retirado.",
    )
    monto_cop: float = Field(default=0, **COLUMN_BOUNDS["monto_cop"], description="COP pagados. En un aporte hace falta este o trm_dia; el otro se deriva de monto. En un retiro se ignora.")
    trm_dia: float = Field(default=0, **COLUMN_BOUNDS["trm_dia"], description="TRM aplicada al aporte (COP por USD). En un retiro se ignora y se usa fondo.trm.")
    fondo: FondoMovimiento
    retiro_total: bool = Field(
        default=False,
        description="Si es true quema las cuotas exactas de la persona y monto es lo que recibió; si es false monto es lo retirado en USD.",
    )

    @model_validator(mode="after")
    def aporte_con_cop(self):
        validate_aporte_conversion(self.tipo, self.monto_cop, self.trm_dia)
        validate_retiro_total(self.tipo, self.retiro_total)
        return self


class MovimientoPreview(BaseModel):
    model_config = STRICT_FINITE

    persona: Name
    tipo: Literal[*ENUM_COLUMNS["tipo"]]
    monto: float = Field(**COLUMN_BOUNDS["monto"])
    valor_total: float = Field(**COLUMN_BOUNDS["valor_total"], description="Valor del fondo después del movimiento.")
    retiro_total: bool = False

    @model_validator(mode="after")
    def retiro_total_valido(self):
        validate_retiro_total(self.tipo, self.retiro_total)
        return self


class ConversionPreview(BaseModel):
    model_config = STRICT_FINITE

    monto: float = Field(**COLUMN_BOUNDS["monto"])
    monto_cop: float = Field(default=0, **COLUMN_BOUNDS["monto_cop"])
    trm_dia: float = Field(default=0, **COLUMN_BOUNDS["trm_dia"])
    trm: float | None = Field(default=None, **TRM_BOUND, description="TRM de hoy contra la que se compara la del aporte.")


class Participante(BaseModel):
    model_config = STRICT_FINITE

    fecha: Fecha = Field(default_factory=_now, description="Si falta, se usa la hora actual de Colombia.")
    nombre: Name
    accion: Literal[*ENUM_COLUMNS["accion"]]


class ResumenParticipante(BaseModel):
    nombre: str
    cuotas: float
    participacion_pct: float
    valor_actual: float
    valor_cop: float
    ganancia_pct: float
    ganancia_cop_pct: float
    ganancia_monto: float
    serie_ganancia: list[float]
    activo: bool


class ResumenSeries(BaseModel):
    aportado: list[float]
    ganancia: list[float]
    ganancia_cop: list[float]
    precio_cuota: list[float]


class ResumenPaso(BaseModel):
    etiqueta: str
    hecho: bool


class Resumen(BaseModel):
    tiene_valuacion: bool
    valor_total: float
    valor_cop: float
    precio_cuota: float
    aportado: float
    ganancia: float
    ganancia_pct: float
    ganancia_cop: float
    ganancia_cop_pct: float
    series: ResumenSeries
    participantes: list[ResumenParticipante]
    oculto_pct: float
    pasos: list[ResumenPaso]
