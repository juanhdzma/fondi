from . import labels, messages
from .config import AUTH_MAX_FAILS, AUTH_WINDOW_S
from .domain import (
    CHART_PERIOD_DEFAULT, CHART_PERIODS, HERO_DEFAULT_RANGE, HERO_RANGES, MOVEMENT_PERIOD_DEFAULT, MOVEMENT_PERIODS,
    MOVEMENT_TYPE_ALL, NAME_MAX_LENGTH, TIPO_DEFAULT, TIPO_FLAGS, TIPOS,
)
from .messages import TIPO_LABELS


def build_meta() -> dict:
    return {
        "tipos": [
            {"valor": tipo, "etiqueta": TIPO_LABELS[tipo][0], "etiqueta_filtro": TIPO_LABELS[tipo][1], **TIPO_FLAGS[tipo]}
            for tipo in TIPOS
        ],
        "tipo_defecto": TIPO_DEFAULT,
        "filtro_tipos_todos": {"valor": MOVEMENT_TYPE_ALL, "etiqueta": labels.ALL_TYPES},
        "filtro_personas_todos": {"valor": "", "etiqueta": labels.ALL_PEOPLE},
        "etiquetas_participante": labels.PARTICIPANT_LABELS,
        "auth_aviso": messages.auth_aviso(AUTH_MAX_FAILS, AUTH_WINDOW_S),
        "busqueda_max": NAME_MAX_LENGTH,
        "retiro_total": labels.RETIRO_TOTAL,
        "etiqueta_monto": labels.ETIQUETA_MONTO,
        "rango_hero_defecto": HERO_DEFAULT_RANGE,
        "periodos_movimientos": [{"valor": value, "etiqueta": label} for value, label, _ in MOVEMENT_PERIODS],
        "periodo_movimientos_defecto": MOVEMENT_PERIOD_DEFAULT,
        "periodos_grafica": [
            {"valor": value, "etiqueta": label, "en_curso": labels.periodo_en_curso(label)} for value, label in CHART_PERIODS
        ],
        "periodo_grafica_defecto": CHART_PERIOD_DEFAULT,
        "rangos_hero": [
            {"valor": key, "nombre": name, "corto": short, "etiqueta": label, "frase": phrase}
            for key, name, short, label, phrase, _ in HERO_RANGES
        ],
    }
