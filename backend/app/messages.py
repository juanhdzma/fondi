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


def aporte_sin_conversion() -> str:
    return "Un aporte necesita el monto en COP o la TRM aplicada, mayor que 0"


def movimiento_detalle(tipo: str, saldo_pct: float | None, monto_cop: float, trm_dia: float) -> str:
    if tipo == "retiro":
        return f"Retiró {_es(saldo_pct or 0.0, 2)}% de su saldo"
    return f"{cop(monto_cop) if monto_cop else '—'} · TRM {_es(trm_dia, 0) if trm_dia else '—'}"


def aviso_trm(deviation_pct: float, above: bool) -> str:
    side = "por encima" if above else "por debajo"
    return f"Confirma: {round(deviation_pct)}% {side} de la TRM de hoy; se guardará esta tasa."


def auth_aviso(max_fails: int, window_s: int) -> str:
    fails = _plural(max_fails, "intento fallido", "intentos fallidos")
    minutes = _plural(round(window_s / 60), "minuto", "minutos")
    return f"Tras {fails} en {minutes}, el acceso se bloquea unos minutos."


def frescura(days: int, last_valuation: str) -> str:
    ago = "hoy" if days <= 0 else "ayer" if days == 1 else f"hace {days} días"
    return f"Actualizado {ago} · última valuación {last_valuation}"


def participantes_resumen(active: int, hidden: int) -> str:
    text = _plural(active, "activo", "activos")
    return f"{text} · {_plural(hidden, 'oculto', 'ocultos')}" if hidden else text


_GRAIN_UNITS = {"week": "semanas", "month": "meses", "year": "años"}


def periodo_span(grain: str, span: int) -> str:
    return f"{span} {_GRAIN_UNITS[grain]}"


def panel_aviso(estado: str, ultimo_retiro: str) -> dict | None:
    if estado == "nuevo":
        return {"titulo": "Todavía no ha aportado.", "detalle": "Sus cifras aparecerán después del primer aporte."}
    if estado == "cerrado":
        return {"titulo": f"Retiró todo su dinero el {ultimo_retiro}.", "detalle": "Esto es su historial en el fondo."}
    return None


def panel_resumen(estado: str, share_pct: float, aportes: int, desde: str) -> str:
    parts = [f"{int(share_pct + 0.5)}% del fondo"] if estado == "activo" else []
    parts.append(_plural(aportes, "aporte", "aportes"))
    if desde:
        parts.append(f"desde {desde}")
    return " · ".join(parts)


def lado_titulo(moneda: str, closed: bool) -> str:
    where = "en dólares" if moneda == "usd" else "en pesos"
    return f"{'Retiró' if closed else 'Hoy tiene'}, {where}"


def lado_etiqueta_puesto(closed: bool) -> str:
    return "Puso en total" if closed else "Tiene puesto"


def lado_etiqueta_ganancia(gain: float, closed: bool) -> str:
    if closed:
        return "Ganó" if gain >= 0 else "Perdió"
    return "Va ganando" if gain >= 0 else "Va perdiendo"
