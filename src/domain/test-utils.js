import { beforeEach } from 'vitest';
import { DEFAULT_META, S } from '../state/state.js';

export const mov = (persona, tipo, monto, cuotas, fecha, extra = {}) =>
  ({ persona, tipo, monto, cuotas, fecha, precio_cuota_dia: monto / Math.abs(cuotas), ...extra });

export function resetState() {
  beforeEach(() => {
    S.meta = { ...DEFAULT_META, tolerancia_cuotas: 1e-6 };
    S.trm = 4000;
    S.historial = [];
    S.movimientos = [];
    S.participantesLog = [];
  });
}
