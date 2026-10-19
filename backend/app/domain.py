from dataclasses import dataclass

# Convertir USD a cuotas con punto flotante deja residuos de ~1e-13: por debajo de esto el
# fondo (o la persona) cuenta como sin cuotas. Sin ella, un fondo vaciado quedaba con 2e-13
# cuotas y el siguiente aporte calculaba precio 0 / 2e-13 = 0 y respondía 400 para siempre.
TOLERANCIA_CUOTAS = 1e-6


@dataclass(frozen=True)
class MovimientoCalculado:
    precio_antes: float
    cuotas: float
    cuotas_nuevas: float
    precio_despues: float


def calcular_movimiento(
    tipo: str, monto: float, valor_fondo: float, cuotas_actuales: float, cuotas_retiro_total: float | None = None,
) -> MovimientoCalculado:
    if cuotas_retiro_total is not None:
        return _retiro_total(monto, valor_fondo, cuotas_actuales, cuotas_retiro_total)

    valor_antes = valor_fondo + monto if tipo == "retiro" else valor_fondo - monto
    if valor_antes < 0:
        raise ValueError("El valor del fondo después no puede ser menor que el aporte")

    precio_antes = valor_antes / cuotas_actuales if cuotas_actuales > TOLERANCIA_CUOTAS else 1
    if precio_antes <= 0:
        raise ValueError("No se puede calcular una cuota con valor cero")

    cuotas = monto / precio_antes
    if tipo == "retiro":
        cuotas = -cuotas
    cuotas_nuevas = cuotas_actuales + cuotas
    precio_despues = valor_fondo / cuotas_nuevas if cuotas_nuevas > TOLERANCIA_CUOTAS else 1
    return MovimientoCalculado(precio_antes, cuotas, cuotas_nuevas, precio_despues)


# Quema exactamente las cuotas de la persona y el monto es lo que recibió de verdad: el precio
# del retiro sale de monto / cuotas y los que se quedan toman valor_fondo / cuotas restantes.
def _retiro_total(monto, valor_fondo, cuotas_actuales, cuotas_persona):
    if cuotas_persona <= TOLERANCIA_CUOTAS:
        raise ValueError("No tiene cuotas para retirar")
    cuotas_nuevas = cuotas_actuales - cuotas_persona
    if cuotas_nuevas <= TOLERANCIA_CUOTAS:
        cuotas_nuevas = 0
    precio_despues = valor_fondo / cuotas_nuevas if cuotas_nuevas else 1
    return MovimientoCalculado(monto / cuotas_persona, -cuotas_persona, cuotas_nuevas, precio_despues)
