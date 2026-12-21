import math
import unicodedata

from .kinds import APORTE, RETIRO

NAME_SHOWN_MAX = 80
TIPO_LABELS = {APORTE: ("Aporte", "Aportes"), RETIRO: ("Retiro", "Retiros")}

_PARTICIPANTE = {
    "agregar": "agregado",
    "quitar": "quitado",
    "ocultar": "ocultado",
    "mostrar": "visible de nuevo",
}


def half_up(value: float) -> int:
    return math.floor(value + 0.5) if math.isfinite(value) else 0


def _es(value: float, decimals: int) -> str:
    return f"{value:,.{decimals}f}".translate(str.maketrans(",.", ".,"))


def usd(value: float) -> str:
    return f"US$ {_es(value, 2)}"


def cop(value: float) -> str:
    return f"$ {_es(value, 0)}"


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def movimiento_guardado(tipo: str, persona: str, monto: float, retiro_total: bool = False) -> str:
    label = "Retiro total" if retiro_total else TIPO_LABELS[tipo][0]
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


def _limit(limit: float) -> str:
    return _es(limit, 0 if float(limit).is_integer() else 2)


def must_be_greater(limit: float) -> str:
    return f"debe ser mayor que {_limit(limit)}"


def must_be_at_least(limit: float) -> str:
    return f"debe ser mayor o igual a {_limit(limit)}"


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


def quitar_con_cuotas(nombre: str, cuotas: float) -> str:
    return f"{nombre} todavía tiene {_es(cuotas, 4)} cuotas; retíralas antes de quitarlo"


def participante_desconocido(nombre: str) -> str:
    shown = "".join(c for c in nombre if unicodedata.category(c) not in ("Cc", "Cf", "Cs"))[:NAME_SHOWN_MAX]
    return f"{shown} no es un participante conocido"


def participante_ya_existe(nombre: str) -> str:
    return f"Ya existe el participante {nombre}"


def trm_no_disponible() -> str:
    return "No se pudo obtener la TRM"


def aporte_sin_conversion() -> str:
    return "Un aporte necesita el monto en COP o la TRM aplicada, mayor que 0"


def movimiento_detalle(tipo: str, saldo_pct: float | None, monto_cop: float, trm_dia: float) -> str:
    if tipo == RETIRO:
        return f"Retiró {_es(saldo_pct or 0.0, 2)}% de su saldo"
    return f"{cop(monto_cop) if monto_cop else '—'} · TRM {_es(trm_dia, 0) if trm_dia else '—'}"


def aviso_cambio_cuota(change_pct: float) -> str:
    direction = "sube" if change_pct > 0 else "baja"
    return f"Confirma: la cuota {direction} {half_up(abs(change_pct))}% de un solo golpe; el valor no se puede corregir después."


def aviso_trm(deviation_pct: float, above: bool) -> str:
    side = "por encima" if above else "por debajo"
    return f"Confirma: {half_up(deviation_pct)}% {side} de la TRM de hoy; se guardará esta tasa."


def auth_aviso(max_fails: int, window_s: int) -> str:
    fails = _plural(max_fails, "intento fallido", "intentos fallidos")
    minutes = _plural(half_up(window_s / 60), "minuto", "minutos")
    return f"Tras {fails} en {minutes}, el acceso se bloquea unos minutos."


def valor_despues_menor() -> str:
    return "El valor del fondo después no puede ser menor que el aporte"


def cuota_valor_cero() -> str:
    return "No se puede calcular una cuota con valor cero"


def sin_cuotas_para_retirar() -> str:
    return "No tiene cuotas para retirar"


def retiro_total_solo_retiro() -> str:
    return "Retiro total solo aplica a un retiro"


def retiro_total_monto_desactualizado(esperado: float, monto: float) -> str:
    return f"Sus cuotas valen cerca de {usd(esperado)} al precio actual y el retiro dice {usd(monto)}: revisa el monto y vuelve a elegir «Retirar todo»"


def retiro_total_valor_desactualizado(esperado: float, valor_total: float) -> str:
    return f"Tras este retiro el fondo debería quedar cerca de {usd(esperado)} y escribiste {usd(valor_total)}: registra primero la valuación vigente y vuelve a elegir «Retirar todo»"


def saldo_insuficiente(persona: str, tiene: float, pide: float) -> str:
    tiene = max(0.0, tiene)
    decimals = 4
    while decimals < 8 and _es(tiene, decimals) == _es(pide, decimals):
        decimals += 1
    return f"{persona} tiene {_es(tiene, decimals)} cuotas y el retiro pide {_es(pide, decimals)}"


def sin_cuotas_en_circulacion() -> str:
    return "No hay cuotas en circulación — registra primero un aporte"


def nombre_vacio() -> str:
    return "no puede estar vacío"


def nombre_largo(limit: int) -> str:
    return f"no puede pasar de {limit} caracteres"


def nombre_con_control() -> str:
    return "no puede tener caracteres de control"


def cuotas_con_signo_contrario(tipo: str) -> str:
    return f"Un {tipo} no puede tener cuotas {'negativas' if tipo == APORTE else 'positivas'}"


def aporte_sin_cop() -> str:
    return "Un aporte necesita un monto en COP mayor que 0"


def conversion_incoherente() -> str:
    return "El monto en COP y la TRM aplicada no son coherentes con el monto en USD"


def fecha_futura() -> str:
    return "no puede ser una fecha futura"


def fecha_anterior(subject: str, shown: str) -> str:
    return f"La fecha no puede ser anterior {subject} ({shown})"


def base_de_datos_no_responde() -> str:
    return "La base de datos no responde"


def at_least_characters(count: int) -> str:
    return f"debe tener al menos {count} caracteres"


def subject_last_valuation() -> str:
    return "a la última valuación"


def subject_last_any_movement() -> str:
    return "al último movimiento"


def subject_last_entry(name: str) -> str:
    return f"al último registro de {name}"


def subject_last_movement(name: str) -> str:
    return f"al último movimiento de {name}"


def nombre_solo_puntos() -> str:
    return "no puede ser solo puntos ni marcas sueltas"


def fecha_antigua(minimum: str) -> str:
    return f"no puede ser anterior al {minimum}"


def fecha_invalida() -> str:
    return "no es una fecha válida; usa AAAA-MM-DD o AAAA-MM-DDTHH:MM"


def fondo_huerfano(valor: float) -> str:
    return f"No queda nadie con cuotas: los {usd(valor)} del fondo los toma el próximo aporte."


def retiro_total_nota(cuotas: float, saldo: float) -> str:
    return f"Se retiran sus {_es(cuotas, 4)} cuotas. Saldo estimado: {usd(saldo)}; pon lo que recibió de verdad."
