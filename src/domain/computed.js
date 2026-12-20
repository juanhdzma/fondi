import { S } from '../state/state.js';
import { sortByDate } from '../utils/dates.js';

export function latest() {
  return S.historial.length ? S.historial[S.historial.length - 1] : null;
}

// El fallback a 1 es solo para el fondo sin historial (la primera cuota vale $1). Con una
// valuación guardada se devuelve su precio tal cual, aunque sea 0: tomar 1 ahí inventaba
// valor para cuotas que no lo tienen y el número salía mal sin que nada lo avisara.
export function precioCuota() {
  const l = latest();
  return l ? l.precio_cuota : 1;
}

export function cuotasCirc() {
  return S.movimientos.reduce((s, m) => s + m.cuotas, 0);
}

// Los retiros nuevos traen monto_cop; solo las filas viejas (monto_cop 0) se convierten con la
// TRM de la valuación de ese día, que se escribe en la misma transacción que el movimiento.
function montoCop(m) {
  if (m.monto_cop > 0) return m.monto_cop;
  if (m.tipo === 'aporte') return 0;
  const dia = String(m.fecha).slice(0, 10);
  const h = S.historial.find(r => String(r.fecha).slice(0, 10) === dia);
  return m.monto * (h?.trm || S.trm || 1);
}

const netOf = (movs, amountOf) => movs.reduce((total, m) => total + (m.tipo === 'retiro' ? -amountOf(m) : amountOf(m)), 0);

export const netContribution = movs => netOf(movs, m => m.monto);

export const aportadoNetoCop = movs => netOf(movs, montoCop);

// Cada snapshot del historial con lo aportado neto a esa fecha y la ganancia resultante,
// en USD y en COP (mismo patrón que historialParticipante, pero sobre todo el fondo).
export function historialGananciaFondo() {
  const movs = sortByDate(S.movimientos);

  return S.historial.map(h => {
    const hasta = movs.filter(m => m.fecha <= h.fecha);
    const aportado = netContribution(hasta);
    const trm = h.trm || S.trm || 1;
    return {
      fecha: h.fecha,
      valor: h.valor_total,
      aportado,
      ganancia: h.valor_total - aportado,
      ganancia_cop: h.valor_total * trm - aportadoNetoCop(hasta),
      precio_cuota: h.precio_cuota,
      trm,
    };
  });
}

export function historialParaGrafica(source = S.historial) {
  const retiros = new Set(S.movimientos.filter(m => m.tipo === 'retiro').map(m => m.fecha));
  return source.filter(h => !retiros.has(h.fecha));
}
