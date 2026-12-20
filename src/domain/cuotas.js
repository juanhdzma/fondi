import { S } from '../state/state.js';

export const shareTolerance = () => S.meta.tolerancia_cuotas;

// El precio de cuota que convierte un aporte/retiro en cuotas tiene que reflejar el valor
// REAL del fondo justo ANTES del movimiento — por eso se deriva de `valorFondo` (el valor
// después, que el admin confirma a mano) y no del último checkpoint guardado, que puede
// estar desactualizado. Con un precio viejo el que entra compra cuotas baratas y se lleva
// gratis la ganancia que era de los que ya estaban (dilución).
export function calcularCuotas({ tipo, monto, valorFondo, cuotasActuales, cuotasRetiroTotal }) {
  if (cuotasRetiroTotal != null) return retiroTotal({ monto: Math.abs(monto), valorFondo, cuotasActuales, cuotasPersona: cuotasRetiroTotal });
  // El signo lo define `tipo`, no el monto: un retiro escrito como -600 tiene que dar lo
  // mismo que 600, no invertir el sentido de `valorAntes`.
  const abs = Math.abs(monto);
  const valorAntes = tipo === 'retiro' ? valorFondo + abs : valorFondo - abs;
  const precioAntes = cuotasActuales > shareTolerance() ? valorAntes / cuotasActuales : 1;
  const cuotas = tipo === 'retiro'
    ? -Math.abs(abs / precioAntes)
    : Math.abs(abs / precioAntes);
  const cuotasNuevas = cuotasActuales + cuotas;
  const precioDespues = cuotasNuevas > shareTolerance() ? valorFondo / cuotasNuevas : 1;

  return { precioAntes, cuotas, cuotasNuevas, precioDespues };
}

// Espejo de _retiro_total() en backend/app/domain.py: quema todas las cuotas de la persona y
// el monto es lo que recibió de verdad, así no queda residuo de punto flotante.
function retiroTotal({ monto, valorFondo, cuotasActuales, cuotasPersona }) {
  const restantes = cuotasActuales - cuotasPersona;
  const cuotasNuevas = restantes > shareTolerance() ? restantes : 0;
  return {
    precioAntes: cuotasPersona > 0 ? monto / cuotasPersona : 0,
    cuotas: -cuotasPersona,
    cuotasNuevas,
    precioDespues: cuotasNuevas ? valorFondo / cuotasNuevas : 1,
  };
}

// El log es append-only: un retiro por más de lo que la persona tiene deja sus cuotas en
// negativo para siempre y todos los porcentajes del fondo quedan mal. La tolerancia absorbe
// el residuo de punto flotante de convertir USD a cuotas; por debajo de ella no hay cuotas.
export function excedeSaldo({ cuotas, cuotasDisponibles }) {
  return -cuotas > cuotasDisponibles + shareTolerance();
}

// Participación de una persona antes y después de un movimiento, en % del fondo.
export function participacion({ cuotasPersona, cuotasTotal, cuotasMovimiento }) {
  const pct = (parte, total) => total > 0 ? Math.max(0, parte) / total * 100 : 0;
  return {
    antes: pct(cuotasPersona, cuotasTotal),
    despues: pct(cuotasPersona + cuotasMovimiento, cuotasTotal + cuotasMovimiento),
  };
}
