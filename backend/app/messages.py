_PARTICIPANTE = {
    "agregar": "agregado",
    "quitar": "quitado",
    "ocultar": "ocultado",
    "mostrar": "visible de nuevo",
}


def _es(value: float, decimals: int) -> str:
    return f"{value:,.{decimals}f}".translate(str.maketrans(",.", ".,"))


def usd(value: float) -> str:
    return f"US$ {_es(value, 2)}"


def cop(value: float) -> str:
    return f"$ {_es(value, 0)}"


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def movimiento_guardado(tipo: str, persona: str, monto: float, retiro_total: bool = False) -> str:
    label = "Retiro total" if retiro_total else tipo.capitalize()
    return f"{label} de {persona} por {usd(monto)} guardado"


def valuacion_guardada(valor_total: float) -> str:
    return f"Valuación del fondo en {usd(valor_total)} guardada"


def participante_guardado(nombre: str, accion: str) -> str:
    return f"Participante {nombre} {_PARTICIPANTE[accion]}"


def import_aplicado(counts: dict[str, int]) -> str:
    return (
        "Importación completada: "
        f"{_plural(counts['historial_fondo'], 'valuación', 'valuaciones')}, "
        f"{_plural(counts['movimientos'], 'movimiento', 'movimientos')} y "
        f"{_plural(counts['participantes_config'], 'cambio de participantes', 'cambios de participantes')}"
    )


def aviso_cuotas_inconsistentes(total: float, ultima: float) -> dict:
    return {
        "codigo": "cuotas_inconsistentes",
        "mensaje": (
            f"Los movimientos suman {_es(total, 4)} cuotas, pero la última valuación registra "
            f"{_es(ultima, 4)} en circulación. Revisa si el historial o los movimientos están incompletos"
        ),
    }


def exceeds_max_mb(subject: str, limit_bytes: int) -> str:
    return f"{subject} supera el máximo de {limit_bytes // (1024 * 1024)} MB"


def exceeds_max(subject: str, unit: str, limit: int) -> str:
    return f"{subject} supera el máximo de {limit:,} {unit}".replace(",", ".")


def must_be_greater(limit: float) -> str:
    return f"debe ser mayor que {limit:g}"


def must_be_at_least(limit: float) -> str:
    return f"debe ser mayor o igual a {limit:g}"


def must_be_at_most(limit: float) -> str:
    return f"debe ser menor o igual a {_es(limit, 0)}"


def cuotas_fuera_de_rango(limit: float) -> str:
    return f"El movimiento deja las cuotas fuera del rango permitido (máximo {_es(limit, 0)})"


def trm_requerida() -> str:
    return "No hay una TRM disponible; ingresa una"


def must_be_one_of(options) -> str:
    return f"debe ser uno de estos valores: {', '.join(options)}"


def participante_no_activo(nombre: str) -> str:
    return f"{nombre} no es un participante activo"


def participante_desconocido(nombre: str) -> str:
    return f"{nombre} no es un participante conocido"


def participante_ya_existe(nombre: str) -> str:
    return f"Ya existe el participante {nombre}"


def trm_no_disponible() -> str:
    return "No se pudo obtener la TRM"
