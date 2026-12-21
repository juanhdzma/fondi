from . import messages
from .config import TRM_DESVIACION_AVISO
from .domain import calcular_movimiento, calcular_valuacion, cop_del_movimiento, share_pct, validate_saldo


def change_pct(new, current):
    return (new - current) / current * 100 if current > 0 else 0.0


def preview_movimiento(m, persona, total_cuotas, persona_cuotas, current_price):
    calculated = calcular_movimiento(
        m.tipo, m.monto, m.valor_total, total_cuotas, persona_cuotas if m.retiro_total else None,
    )
    validate_saldo(persona, persona_cuotas, calculated.cuotas)
    return {
        "precio_antes": calculated.precio_antes,
        "cuotas": calculated.cuotas,
        "precio_despues": calculated.precio_despues,
        "cambio_precio_pct": change_pct(calculated.precio_despues, current_price),
        "participacion_antes_pct": share_pct(persona_cuotas, total_cuotas),
        "participacion_despues_pct": share_pct(persona_cuotas + calculated.cuotas, total_cuotas + calculated.cuotas),
        "aviso": messages.fondo_huerfano(m.valor_total) if m.retiro_total and calculated.cuotas_nuevas == 0 else None,
        "nota": messages.retiro_total_nota(persona_cuotas, persona_cuotas * current_price) if m.retiro_total else None,
    }


def preview_fondo(valor_total, total_cuotas, has_historial, current_price):
    valuation = calcular_valuacion(valor_total, total_cuotas, has_historial)
    return {
        "precio_cuota": valuation.precio_cuota,
        "cambio_pct": change_pct(valuation.precio_cuota, current_price),
        "primer_registro": not has_historial,
    }


def preview_conversion(monto, monto_cop, trm_dia, reference):
    if monto_cop <= 0 and trm_dia <= 0:
        return {"monto_cop": 0.0, "trm_aplicada": 0.0, "aviso": None}
    cop, rate = cop_del_movimiento("aporte", monto, monto_cop, trm_dia, 0)
    deviation = abs(rate - reference) / reference if reference else 0.0
    aviso = messages.aviso_trm(deviation * 100, rate > reference) if deviation > TRM_DESVIACION_AVISO else None
    return {"monto_cop": cop, "trm_aplicada": rate, "aviso": aviso}
