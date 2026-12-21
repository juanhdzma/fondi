ALL_PEOPLE = "Todos"
ALL_TYPES = "Todos"
PARTICIPANT_LABELS = {"inactivo": "inactivo", "oculto": "Oculto", "activo": "Activo"}


def year_current(year: int) -> str:
    return f"{year} a la fecha"


def month_current(month_name: str, day: int) -> str:
    return f"{month_name.capitalize()} al {day}"


def week_long(label: str) -> str:
    return f"semana del {label}"


def week_current(label: str) -> str:
    return f"Esta semana (desde el {label})"


def titulo_pasos(count: int) -> str:
    return f"Configura el fondo en {count} pasos"


def periodo_en_curso(label: str) -> str:
    return f"{label} en curso"


RETIRO_TOTAL = {"recibo": "RETIRO TOTAL", "monto": "Monto recibido", "cuotas": "(todas)"}
ETIQUETA_MONTO = "Monto"


def sin_movimientos(filtrado: bool) -> dict:
    if filtrado:
        return {"titulo": "Sin movimientos", "texto": "Ningún movimiento coincide con los filtros."}
    return {"titulo": "Sin movimientos", "texto": "Los aportes y retiros aparecerán aquí."}

FIELD_LABELS = {
    "fecha": "Fecha",
    "persona": "Persona",
    "nombre": "Nombre",
    "tipo": "Tipo",
    "accion": "Acción",
    "monto": "Monto",
    "monto_cop": "Monto en COP",
    "trm": "TRM",
    "trm_dia": "TRM del día",
    "precio_cuota": "Precio de la cuota",
    "precio_cuota_dia": "Precio de la cuota del día",
    "valor_total": "Valor del fondo",
    "fondo": "Fondo",
    "retiro_total": "Retiro total",
    "q": "Búsqueda",
    "periodo": "Período",
    "file": "Archivo",
    "idempotency-key": "Clave de guardado",
}
