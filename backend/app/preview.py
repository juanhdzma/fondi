from .domain import calcular_movimiento, calcular_valuacion, validate_saldo


def change_pct(new, current):
    return (new - current) / current * 100 if current > 0 else 0.0


def _share_pct(part, total):
    return max(0, part) / total * 100 if total > 0 else 0.0


def preview_movimiento(m, persona, total_cuotas, persona_cuotas, current_price):
    calculated = calcular_movimiento(
        m.tipo, m.monto, m.valor_total, total_cuotas, persona_cuotas if m.retiro_total else None,
    )
    validate_saldo(persona, persona_cuotas, calculated.cuotas)
    return {
        "precio_antes": calculated.precio_antes,
        "cuotas": calculated.cuotas,
        "cuotas_nuevas": calculated.cuotas_nuevas,
        "precio_despues": calculated.precio_despues,
        "cambio_precio_pct": change_pct(calculated.precio_despues, current_price),
        "participacion_antes_pct": _share_pct(persona_cuotas, total_cuotas),
        "participacion_despues_pct": _share_pct(persona_cuotas + calculated.cuotas, total_cuotas + calculated.cuotas),
        "fondo_huerfano": m.retiro_total and calculated.cuotas_nuevas == 0,
    }


def preview_fondo(valor_total, total_cuotas, has_historial, current_price):
    valuation = calcular_valuacion(valor_total, total_cuotas, has_historial)
    return {
        "precio_cuota": valuation.precio_cuota,
        "cambio_pct": change_pct(valuation.precio_cuota, current_price),
        "primer_registro": not has_historial,
    }
