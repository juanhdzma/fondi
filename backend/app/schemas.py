from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from .dates import normalize_fecha, now_local, reject_future
from .domain import (
    COLUMN_BOUNDS, ENUM_COLUMNS, TRM_BOUND, clean_name, validate_aporte_conversion, validate_retiro_total,
)

Fecha = Annotated[str, AfterValidator(normalize_fecha), AfterValidator(reject_future)]


# Pydantic passes the validated data to a one-parameter default_factory: now_local(now=None) would receive it.
# Defaults skip validation, so the date is normalized here to match what a typed one would become.
def _now() -> str:
    return normalize_fecha(now_local())


Name = Annotated[str, AfterValidator(clean_name)]

# `inf` passes any gt/ge and `nan` has no constraint: an infinite amount was stored with a 201
# and reads answered 500 forever (json cannot serialize inf) on an append-only log.
STRICT_FINITE = ConfigDict(allow_inf_nan=False, extra="forbid")

TRM_DESCRIPTION = "TRM del fondo. Si falta, se usa la de la última valuación guardada."


class FondoMovimiento(BaseModel):
    model_config = STRICT_FINITE

    # ge=0, not gt=0: a total withdrawal leaves the fund at 0 with 0 shares, which is valid.
    valor_total: float = Field(**COLUMN_BOUNDS["valor_total"])
    trm: float | None = Field(default=None, **TRM_BOUND, description=TRM_DESCRIPTION)


class Fondo(BaseModel):
    model_config = STRICT_FINITE

    fecha: Fecha = Field(default_factory=_now, description="Si falta, se usa la hora actual de Colombia.")
    valor_total: float = Field(**COLUMN_BOUNDS["valor_total"])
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
    trm: float | None = Field(default=None, **TRM_BOUND, description=TRM_DESCRIPTION)
    monto_cop: float = Field(default=0, **COLUMN_BOUNDS["monto_cop"], description="COP pagados por el aporte; sirve de TRM si aún no hay valuación.")
    trm_dia: float = Field(default=0, **COLUMN_BOUNDS["trm_dia"], description="TRM aplicada al aporte; sirve de TRM si aún no hay valuación.")
    fecha: Fecha | None = Field(default=None, description="Si viene, el preview rechaza lo mismo que rechazaría la escritura.")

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
    trm: float
    trm_origen: Literal["viva", "valuacion", "ninguna"]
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
    titulo_pasos: str
    pasos: list[ResumenPaso]
