from .messages import _plural, half_up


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
    parts = [f"{half_up(share_pct)}% del fondo"] if estado == "activo" else []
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


def conteo_movimientos(n: int) -> str:
    return f"{n} mov."


ESTADO_ETIQUETAS = {"activo": "Con saldo", "cerrado": "Sin saldo", "nuevo": "Sin aportes"}


def estado_etiqueta(estado: str) -> str:
    return ESTADO_ETIQUETAS[estado]


def pasos_configuracion(hay_participantes: bool, hay_movimientos: bool, hay_valuacion: bool) -> list[dict]:
    steps = (
        ("Agregar participantes", hay_participantes),
        ("Registrar los primeros aportes", hay_movimientos),
        ("Registrar el valor del fondo", hay_valuacion),
    )
    return [{"etiqueta": label, "hecho": done} for label, done in steps]
