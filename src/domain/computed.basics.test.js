import { describe, expect, it } from 'vitest';
import { S } from '../state/state.js';
import { latest, precioCuota, cuotasCirc } from './computed.js';
import { mov, resetState } from './test-utils.js';

resetState();

describe('latest / precioCuota / cuotasCirc', () => {
  it('sin historial: precio de cuota inicial de $1', () => {
    expect(latest()).toBe(null);
    expect(precioCuota()).toBe(1);
  });

  it('toma la última valuación del historial', () => {
    S.historial = [
      { fecha: '2026-01-01', valor_total: 1000, precio_cuota: 1, cuotas_circ: 1000, trm: 4000 },
      { fecha: '2026-02-01', valor_total: 1200, precio_cuota: 1.2, cuotas_circ: 1000, trm: 4000 },
    ];
    expect(latest().fecha).toBe('2026-02-01');
    expect(precioCuota()).toBe(1.2);
  });

  it('una valuación en 0 no se disfraza de cuota a $1', () => {
    // Solo llega por import; devolver 1 ahí inventaba valor para cuotas que no lo tienen.
    S.historial = [{ fecha: '2026-01-01', valor_total: 0, precio_cuota: 0, cuotas_circ: 1000, trm: 4000 }];
    expect(precioCuota()).toBe(0);
  });

  it('las cuotas en circulación son la suma de los movimientos, retiros incluidos', () => {
    S.movimientos = [
      mov('Ana', 'aporte', 1000, 1000, '2026-01-01'),
      mov('Luis', 'aporte', 500, 500, '2026-01-02'),
      mov('Ana', 'retiro', 200, -200, '2026-01-03'),
    ];
    expect(cuotasCirc()).toBe(1300);
  });
});
