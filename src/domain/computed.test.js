import { describe, expect, it } from 'vitest';
import { S } from '../state/state.js';
import { aportadoNetoCop, historialGananciaFondo, historialParaGrafica, netContribution } from './computed.js';
import { mov, resetState } from './test-utils.js';

resetState();

describe('historialGananciaFondo', () => {
  it('descuenta los aportes netos acumulados a cada fecha', () => {
    S.historial = [
      { fecha: '2026-01-01', valor_total: 1000, precio_cuota: 1, cuotas_circ: 1000, trm: 4000 },
      { fecha: '2026-02-01', valor_total: 1200, precio_cuota: 1.2, cuotas_circ: 1000, trm: 4000 },
      { fecha: '2026-03-01', valor_total: 1900, precio_cuota: 1.27, cuotas_circ: 1500, trm: 4000 },
    ];
    S.movimientos = [
      mov('Ana', 'aporte', 1000, 1000, '2026-01-01'),
      mov('Luis', 'aporte', 600, 500, '2026-03-01'),
    ];

    const g = historialGananciaFondo();
    expect(g[0].ganancia).toBeCloseTo(0, 10);
    expect(g[1].ganancia).toBeCloseTo(200, 10);
    expect(g[2].ganancia).toBeCloseTo(300, 10);
  });

  it('un retiro no se lee como pérdida', () => {
    S.historial = [
      { fecha: '2026-01-01', valor_total: 1000, precio_cuota: 1, cuotas_circ: 1000, trm: 4000 },
      { fecha: '2026-02-01', valor_total: 400, precio_cuota: 1, cuotas_circ: 400, trm: 4000 },
    ];
    S.movimientos = [
      mov('Ana', 'aporte', 1000, 1000, '2026-01-01'),
      mov('Ana', 'retiro', 600, -600, '2026-02-01'),
    ];

    expect(historialGananciaFondo()[1].ganancia).toBeCloseTo(0, 10);
  });

  it('expone lo aportado y la ganancia en COP de cada fecha', () => {
    S.historial = [
      { fecha: '2026-01-01', valor_total: 1000, precio_cuota: 1, cuotas_circ: 1000, trm: 4000 },
      { fecha: '2026-02-01', valor_total: 1100, precio_cuota: 1.1, cuotas_circ: 1000, trm: 3800 },
    ];
    S.movimientos = [mov('Ana', 'aporte', 1000, 1000, '2026-01-01', { monto_cop: 4_000_000 })];

    const [first, second] = historialGananciaFondo();
    expect(first.aportado).toBe(1000);
    expect(second.valor).toBe(1100);
    expect(second.ganancia_cop).toBeCloseTo(1100 * 3800 - 4_000_000, 6);
  });
});

describe('netContribution', () => {
  it('suma aportes y resta retiros', () => {
    const movs = [mov('Ana', 'aporte', 1000, 1000, '2026-01-01'), mov('Ana', 'retiro', 300, -300, '2026-01-02')];
    expect(netContribution(movs)).toBe(700);
    expect(netContribution([])).toBe(0);
  });
});

describe('historialParaGrafica', () => {
  it('omite el snapshot creado junto a un retiro', () => {
    S.historial = [
      { fecha: '2026-01-01T00:00', valor_total: 1000 },
      { fecha: '2026-01-02T00:00', valor_total: 400 },
    ];
    S.movimientos = [mov('Ana', 'retiro', 600, -600, '2026-01-02T00:00')];

    expect(historialParaGrafica()).toEqual([S.historial[0]]);
  });
});

describe('aportadoNetoCop de retiros', () => {
  it('usa el monto_cop guardado del retiro, no la TRM de la valuación', () => {
    S.historial = [{ fecha: '2026-02-01', valor_total: 600, precio_cuota: 1.2, cuotas_circ: 500, trm: 3000 }];
    const retiro = mov('Ana', 'retiro', 100, -83, '2026-02-01', { monto_cop: 420000, trm_dia: 4200 });
    expect(aportadoNetoCop([retiro])).toBe(-420000);
  });

  it('una fila vieja con monto_cop 0 cae a la TRM de la valuación de ese día', () => {
    S.historial = [{ fecha: '2026-02-01', valor_total: 600, precio_cuota: 1.2, cuotas_circ: 500, trm: 3000 }];
    const retiro = mov('Ana', 'retiro', 100, -83, '2026-02-01', { monto_cop: 0, trm_dia: 4200 });
    expect(aportadoNetoCop([retiro])).toBe(-300000);
  });
});


