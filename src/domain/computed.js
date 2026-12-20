import { S } from '../state/state.js';
import { PARTICIPANT_COLORS } from '../state/config.js';
import { shareTolerance } from './cuotas.js';
import { sortByDate } from '../utils/dates.js';

function memoizeOnState(selectDeps, compute) {
  let deps = null;
  let value;
  return () => {
    const next = selectDeps();
    if (!deps || next.some((dep, index) => dep !== deps[index])) {
      deps = next;
      value = compute();
    }
    return value;
  };
}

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

// Participantes activos según el log agregar/quitar (última acción por nombre gana).
// Se ordena por fecha y no se confía en el orden en que vienen las filas: después de un
// import el orden es el del xlsx, y ahí un "quitar" viejo puede venir después de un
// "agregar" nuevo y sacar de la lista a alguien que sí está activo.
export function participantesActivos() {
  const estado = new Map();
  for (const p of sortByDate(S.participantesLog)) {
    if (p.accion === 'agregar' || p.accion === 'quitar') estado.set(p.nombre, p.accion);
  }
  return [...estado.entries()]
    .filter(([, accion]) => accion === 'agregar')
    .map(([nombre]) => nombre);
}

const hiddenNames = memoizeOnState(() => [S.participantesLog], () => {
  const hidden = new Set();
  for (const p of sortByDate(S.participantesLog)) {
    if (p.accion === 'ocultar') hidden.add(p.nombre);
    if (p.accion === 'mostrar') hidden.delete(p.nombre);
  }
  return hidden;
});

export function participanteOculto(nombre) {
  return hiddenNames().has(nombre);
}

export function participantesVisiblesActivos() {
  return participantesActivos().filter(nombre => !participanteOculto(nombre));
}

// Activos + cualquiera con movimientos históricos (aunque haya sido quitado después)
export function participantesTodos() {
  const activos = participantesVisiblesActivos();
  const vistos = new Set(activos);
  const extra = [];
  for (const m of S.movimientos) {
    if (!vistos.has(m.persona)) { vistos.add(m.persona); extra.push(m.persona); }
  }
  return [...activos, ...extra].filter(nombre => !participanteOculto(nombre));
}

export function calcParticipante(nombre) {
  const movs          = S.movimientos.filter(m => m.persona === nombre);
  const cuotas        = movs.reduce((s, m) => s + m.cuotas, 0);
  const aportes       = movs.filter(m => m.tipo === 'aporte');
  const retiros       = movs.filter(m => m.tipo === 'retiro');
  const aportes_monto = aportes.reduce((s, m) => s + m.monto, 0);
  const retiros_monto = retiros.reduce((s, m) => s + m.monto, 0);
  const pc            = precioCuota();
  const valor_actual  = cuotas * pc;
  const { ganancia_pct, ganancia_cop_pct } = rendimientoPct(movs);
  const ganancia_monto= valor_actual + retiros_monto - aportes_monto;
  const ganancia_cop  = gananciaCop(movs, valor_actual);

  const cop_invertido  = aportes.reduce((s, m) => s + (m.monto_cop || 0), 0);
  const has_cop        = cop_invertido > 0;
  const trm_actual     = S.trm || 1;
  const valor_cop      = valor_actual * trm_actual;

  return {
    nombre, cuotas, valor_actual, aportes_monto, retiros_monto,
    ganancia_pct, ganancia_monto,
    cop_invertido, has_cop, valor_cop, ganancia_cop, ganancia_cop_pct,
  };
}

// Rendimiento por precio de cuota: la cuota de hoy contra el precio promedio de compra.
// No divide por aportes − retiros: ese denominador se achica con cada retiro e infla el %.
export function rendimientoPct(movs) {
  const aportes = movs.filter(m => m.tipo === 'aporte');
  const cuotas  = aportes.reduce((s, m) => s + m.cuotas, 0);
  if (cuotas <= 0) return { ganancia_pct: 0, ganancia_cop_pct: 0 };
  const pc      = precioCuota();
  const promUsd = aportes.reduce((s, m) => s + m.monto, 0) / cuotas;
  const promCop = aportes.reduce((s, m) => s + (m.monto_cop || 0), 0) / cuotas;
  return {
    ganancia_pct:     promUsd > 0 ? (pc - promUsd) / promUsd * 100 : 0,
    ganancia_cop_pct: promCop > 0 ? (pc * (S.trm || 1) - promCop) / promCop * 100 : 0,
  };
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

export function gananciaCop(movs, valorUsd) {
  return valorUsd * (S.trm || 1) - aportadoNetoCop(movs);
}

export function porcentajeRetiro(movimiento) {
  const index = S.movimientos.indexOf(movimiento);
  const cuotasAntes = S.movimientos
    .slice(0, index)
    .filter(m => m.persona === movimiento.persona)
    .reduce((total, m) => total + m.cuotas, 0);
  const saldoAntes = cuotasAntes * movimiento.precio_cuota_dia;
  return saldoAntes > 0 ? movimiento.monto / saldoAntes * 100 : 0;
}

const participantColors = memoizeOnState(() => [S.movimientos, S.participantesLog, S.historial], () => {
  const sharesByName = new Map();
  for (const m of S.movimientos) sharesByName.set(m.persona, (sharesByName.get(m.persona) ?? 0) + m.cuotas);
  const ranked = participantesTodos().sort((a, b) => (sharesByName.get(b) ?? 0) - (sharesByName.get(a) ?? 0));
  return new Map(ranked.map((name, index) => [name, PARTICIPANT_COLORS[index % PARTICIPANT_COLORS.length]]));
});

export const participanteColor = nombre => participantColors().get(nombre) ?? PARTICIPANT_COLORS[0];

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

// Valor de la inversión del participante y su neto invertido en cada snapshot del
// historial del fondo, usando sus cuotas/aportes acumulados a esa fecha (no los totales actuales)
export function historialParticipante(nombre) {
  const movs = sortByDate(S.movimientos.filter(m => m.persona === nombre));

  return S.historial.map(h => {
    const hasta = movs.filter(m => m.fecha <= h.fecha);
    const cuotas = hasta.reduce((s, m) => s + m.cuotas, 0);
    const invertido = netContribution(hasta);
    return { fecha: h.fecha, valor: cuotas * h.precio_cuota, invertido, aportado_cop: aportadoNetoCop(hasta), trm: h.trm };
  });
}

// Estado del panel de un participante: 'nuevo' si nunca aportó, 'cerrado' si retiró todas sus
// cuotas (con la fecha del último retiro para el aviso), 'activo' en otro caso.
export function estadoParticipante(nombre, tolerancia = shareTolerance()) {
  const movs = sortByDate(S.movimientos.filter(m => m.persona === nombre));
  const aportes = movs.filter(m => m.tipo === 'aporte').length;
  const cuotas = movs.reduce((s, m) => s + m.cuotas, 0);
  const retiros = movs.filter(m => m.tipo === 'retiro');
  const estado = !movs.length ? 'nuevo' : cuotas <= tolerancia ? 'cerrado' : 'activo';
  return { estado, aportes, desde: movs[0]?.fecha ?? '', ultimoRetiro: retiros.at(-1)?.fecha ?? '' };
}
