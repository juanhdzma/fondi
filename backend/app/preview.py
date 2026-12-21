from . import messages
from .domain import APORTE, FUND_CHANGE_NOTICE_PCT, TRM_DESVIACION_AVISO, calcular_valuacion, cop_del_movimiento, share_pct
from .gains import pct_of


def change_pct(new, current):
    return pct_of(new - current, current, 0.0)


def preview_movimiento(m, prepared, current_price):
    calculated, persona_cuotas, total_cuotas = prepared.calculated, prepared.persona_cuotas, prepared.total_cuotas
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


def preview_fondo(valor_total, total_cuotas, current_price):
    valuation = calcular_valuacion(valor_total, total_cuotas)
    change = change_pct(valuation.precio_cuota, current_price)
    return {
        "precio_cuota": valuation.precio_cuota,
        "cambio_pct": change,
        "aviso": messages.aviso_cambio_cuota(change) if abs(change) > FUND_CHANGE_NOTICE_PCT else None,
    }


def preview_conversion(monto, monto_cop, trm_dia, reference):
    if monto_cop <= 0 and trm_dia <= 0:
        return {"monto_cop": 0.0, "trm_aplicada": 0.0, "aviso": None}
    cop, rate = cop_del_movimiento(APORTE, monto, monto_cop, trm_dia, 0)
    deviation = abs(rate - reference) / reference if reference else 0.0
    aviso = messages.aviso_trm(deviation * 100, rate > reference) if deviation > TRM_DESVIACION_AVISO else None
    return {"monto_cop": cop, "trm_aplicada": rate, "aviso": aviso}
