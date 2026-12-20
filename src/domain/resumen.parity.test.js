import { describe, expect, it } from 'vitest';
import cases from '../../backend/tests/fixtures/resumen-cases.json';
import { S } from '../state/state.js';
import { shareTolerance } from './cuotas.js';
import {
  calcParticipante, cuotasCirc, gananciaCop, historialGananciaFondo, historialParticipante, latest,
  netContribution, participantesActivos, participantesTodos, participantesVisiblesActivos, rendimientoPct,
} from './computed.js';
import { resetState } from './test-utils.js';

const HIDDEN_SHARE_MIN_PERCENT = 0.5;

function summaryFromComputed() {
  const current = latest();
  const totalShares = cuotasCirc();
  const people = participantesTodos()
    .map(name => calcParticipante(name))
    .filter(p => p.cuotas > shareTolerance())
    .sort((a, b) => b.cuotas - a.cuotas);
  const active = new Set(participantesVisiblesActivos());
  const share = p => (totalShares > 0 ? Math.max(0, p.cuotas) / totalShares * 100 : 0);
  const hidden = Math.max(0, 100 - people.reduce((t, p) => t + share(p), 0));
  const contributed = netContribution(S.movimientos);
  const returns = rendimientoPct(S.movimientos);
  const history = historialGananciaFondo();
  const value = current?.valor_total ?? 0;
  return {
    trm: S.trm,
    tiene_valuacion: Boolean(current),
    valor_total: value,
    valor_cop: value * (S.trm || 1),
    precio_cuota: current ? current.precio_cuota : 1,
    aportado: contributed,
    ganancia: current ? value - contributed : 0,
    ganancia_pct: returns.ganancia_pct,
    ganancia_cop: current ? gananciaCop(S.movimientos, value) : 0,
    ganancia_cop_pct: returns.ganancia_cop_pct,
    series: {
      aportado: history.map(r => r.aportado),
      ganancia: history.map(r => r.ganancia),
      ganancia_cop: history.map(r => r.ganancia_cop),
      precio_cuota: history.map(r => r.precio_cuota),
    },
    participantes: people.map(p => ({
      nombre: p.nombre,
      cuotas: p.cuotas,
      participacion_pct: share(p),
      valor_actual: p.valor_actual,
      valor_cop: p.valor_cop,
      ganancia_pct: p.ganancia_pct,
      ganancia_cop_pct: p.ganancia_cop_pct,
      ganancia_monto: p.ganancia_monto,
      serie_ganancia: historialParticipante(p.nombre).map(r => r.valor - r.invertido),
      activo: active.has(p.nombre),
    })),
    oculto_pct: hidden > HIDDEN_SHARE_MIN_PERCENT ? hidden : 0,
    pasos: { hay_participantes: participantesActivos().length > 0, hay_movimientos: S.movimientos.length > 0 },
  };
}

function loadCase({ historial, movimientos, participantes, trm }) {
  const byDay = new Map();
  for (const h of [...historial].sort((a, b) => a.fecha.localeCompare(b.fecha))) byDay.set(h.fecha.slice(0, 10), h);
  const lastTrm = [...historial].sort((a, b) => a.fecha.localeCompare(b.fecha)).reverse().find(h => h.trm > 0)?.trm;
  S.historial = [...byDay.values()];
  S.movimientos = movimientos;
  S.participantesLog = participantes;
  S.trm = trm > 0 ? trm : lastTrm ?? 1;
}

resetState();

describe('the Resumen figures from computed.js match the backend fixture', () => {
  it.each(cases.map(c => [c.name, c]))('%s', (_name, c) => {
    loadCase(c);
    expect(JSON.parse(JSON.stringify(summaryFromComputed()))).toEqual(c.expected);
  });
});
