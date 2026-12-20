import { describe, expect, it } from 'vitest';
import { S } from '../state/state.js';
import {
  calcParticipante, aportadoNetoCop, rendimientoPct, historialParticipante, historialGananciaFondo,
  historialParaGrafica, porcentajeRetiro, netContribution,
} from './computed.js';
import { mov, resetState } from './test-utils.js';

resetState();

describe('calcParticipante', () => {
  it('sin movimientos devuelve ceros, no NaN', () => {
    S.historial = [{ fecha: '2026-01-01', valor_total: 1000, precio_cuota: 1, cuotas_circ: 1000, trm: 4000 }];
    const p = calcParticipante('Fantasma');

    expect(p.cuotas).toBe(0);
    expect(p.valor_actual).toBe(0);
    expect(p.ganancia_monto).toBe(0);
    expect(p.ganancia_pct).toBe(0);
    expect(p.has_cop).toBe(false);
    for (const v of Object.values(p)) expect(Number.isNaN(v)).toBe(false);
  });

  it('valor actual y ganancia con el fondo arriba', () => {
    S.historial = [{ fecha: '2026-02-01', valor_total: 1200, precio_cuota: 1.2, cuotas_circ: 1000, trm: 4000 }];
    S.movimientos = [mov('Ana', 'aporte', 1000, 1000, '2026-01-01', { monto_cop: 4000000, trm_dia: 4000 })];

    const p = calcParticipante('Ana');
    expect(p.cuotas).toBe(1000);
    expect(p.valor_actual).toBeCloseTo(1200, 10);
    expect(p.ganancia_monto).toBeCloseTo(200, 10);
    expect(p.ganancia_pct).toBeCloseTo(20, 10);
  });

  it('un retiro no cuenta como pérdida: la ganancia suma lo ya retirado', () => {
    // Aporta 1000, el fondo sube 20%, retira 600. Le quedan cuotas por 600 y ya sacó 600:
    // no ganó ni perdió nada por retirar, la ganancia sigue siendo la del fondo.
    S.historial = [{ fecha: '2026-02-01', valor_total: 600, precio_cuota: 1.2, cuotas_circ: 500, trm: 4000 }];
    S.movimientos = [
      mov('Ana', 'aporte', 1000, 1000, '2026-01-01'),
      mov('Ana', 'retiro', 600, -500, '2026-02-01'),
    ];

    const p = calcParticipante('Ana');
    expect(p.cuotas).toBeCloseTo(500, 10);
    expect(p.valor_actual).toBeCloseTo(600, 10);
    expect(p.ganancia_monto).toBeCloseTo(200, 10);
  });

  it('calcula el valor actual en COP', () => {
    S.trm = 5000;
    S.historial = [{ fecha: '2026-02-01', valor_total: 1200, precio_cuota: 1.2, cuotas_circ: 1000, trm: 5000 }];
    S.movimientos = [mov('Ana', 'aporte', 1000, 1000, '2026-01-01', { monto_cop: 4000000, trm_dia: 4000 })];

    const p = calcParticipante('Ana');
    expect(p.has_cop).toBe(true);
    expect(p.valor_cop).toBeCloseTo(6000000, 6);
    expect(p.ganancia_cop_pct).toBeCloseTo((1.2 * 5000 - 4000) / 4000 * 100, 10);
  });

  it('ganancia en COP: valor a TRM actual + retiros a TRM de su día − aportes en COP', () => {
    S.trm = 5000;
    S.historial = [
      { fecha: '2026-01-01', valor_total: 1000, precio_cuota: 1, cuotas_circ: 1000, trm: 4000 },
      { fecha: '2026-02-01', valor_total: 900, precio_cuota: 1.2, cuotas_circ: 750, trm: 4500 },
    ];
    S.movimientos = [
      mov('Ana', 'aporte', 1000, 1000, '2026-01-01', { monto_cop: 4000000, trm_dia: 4000 }),
      mov('Ana', 'retiro', 300, -250, '2026-02-01'),
    ];

    const p = calcParticipante('Ana');
    expect(p.ganancia_cop).toBeCloseTo(900 * 5000 + 300 * 4500 - 4000000, 6);
    expect(aportadoNetoCop(S.movimientos)).toBeCloseTo(4000000 - 300 * 4500, 6);
  });
});

describe('rendimientoPct', () => {
  it('un retiro no infla el %: mide cuánto subió la cuota sobre el precio de compra', () => {
    S.trm = 5000;
    S.historial = [{ fecha: '2026-02-01', valor_total: 750, precio_cuota: 1.5, cuotas_circ: 500, trm: 5000 }];
    S.movimientos = [
      mov('Ana', 'aporte', 1000, 1000, '2026-01-01', { monto_cop: 4000000, trm_dia: 4000 }),
      mov('Ana', 'retiro', 750, -500, '2026-02-01'),
    ];

    const r = rendimientoPct(S.movimientos);
    expect(r.ganancia_pct).toBeCloseTo(50, 10);
    expect(r.ganancia_cop_pct).toBeCloseTo((1.5 * 5000 - 4000) / 4000 * 100, 10);
  });
});

describe('porcentajeRetiro', () => {
  it('usa el saldo de la persona justo antes del retiro', () => {
    const aporte = mov('Ana', 'aporte', 1000, 1000, '2026-01-01');
    const retiro = mov('Ana', 'retiro', 600, -500, '2026-02-01');
    S.movimientos = [aporte, retiro];

    expect(porcentajeRetiro(retiro)).toBe(50);
  });
});

describe('historialParticipante', () => {
  it('usa las cuotas acumuladas a cada fecha, no las de hoy', () => {
    S.historial = [
      { fecha: '2026-01-01', valor_total: 1000, precio_cuota: 1, cuotas_circ: 1000, trm: 4000 },
      { fecha: '2026-02-01', valor_total: 2200, precio_cuota: 1.1, cuotas_circ: 2000, trm: 4000 },
    ];
    S.movimientos = [
      mov('Ana', 'aporte', 1000, 1000, '2026-01-01'),
      mov('Ana', 'aporte', 1100, 1000, '2026-02-01'),
    ];

    const h = historialParticipante('Ana');
    expect(h[0]).toEqual({ fecha: '2026-01-01', valor: 1000, invertido: 1000, aportado_cop: 0, trm: 4000 });
    expect(h[1].valor).toBeCloseTo(2200, 10);
    expect(h[1].invertido).toBeCloseTo(2100, 10);
  });

  it('un movimiento posterior a la valuación no cuenta en ese punto', () => {
    S.historial = [{ fecha: '2026-01-01', valor_total: 1000, precio_cuota: 1, cuotas_circ: 1000, trm: 4000 }];
    S.movimientos = [mov('Ana', 'aporte', 500, 500, '2026-06-01')];

    expect(historialParticipante('Ana')[0]).toEqual({ fecha: '2026-01-01', valor: 0, invertido: 0, aportado_cop: 0, trm: 4000 });
  });
});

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


describe('porcentajeRetiro sin saldo previo', () => {
  it('un retiro sin aportes antes da 0 y no Infinity', () => {
    const retiro = mov('Ana', 'retiro', 100, -100, '2026-01-01');
    S.movimientos = [retiro];
    expect(porcentajeRetiro(retiro)).toBe(0);
  });
});

describe('rendimientoPct con datos incompletos', () => {
  const historial = [{ fecha: '2026-02-01', valor_total: 1500, precio_cuota: 1.5, cuotas_circ: 1000, trm: 4000 }];

  it.each([[null], [undefined], [0]])('monto_cop %s: el % en COP es 0 y el de USD se calcula', monto_cop => {
    S.historial = historial;
    const r = rendimientoPct([mov('Ana', 'aporte', 1000, 1000, '2026-01-01', { monto_cop })]);
    expect(r.ganancia_cop_pct).toBe(0);
    expect(r.ganancia_pct).toBeCloseTo(50, 10);
  });

  it('sin aportes devuelve 0 en ambos', () => {
    expect(rendimientoPct([mov('Ana', 'retiro', 10, -10, '2026-01-01')])).toEqual({ ganancia_pct: 0, ganancia_cop_pct: 0 });
  });

  it('sin TRM usa 1 y no NaN', () => {
    S.trm = null;
    S.historial = historial;
    const r = rendimientoPct([mov('Ana', 'aporte', 1000, 1000, '2026-01-01', { monto_cop: 1000 })]);
    expect(r.ganancia_cop_pct).toBeCloseTo(50, 10);
  });
});

describe('calcParticipante sin TRM', () => {
  it('valora en COP con TRM 1 en vez de producir NaN o 0', () => {
    S.trm = null;
    S.historial = [{ fecha: '2026-02-01', valor_total: 1200, precio_cuota: 1.2, cuotas_circ: 1000, trm: 0 }];
    S.movimientos = [mov('Ana', 'aporte', 1000, 1000, '2026-01-01', { monto_cop: 1000 })];
    const p = calcParticipante('Ana');
    expect(p.valor_cop).toBeCloseTo(1200, 10);
    expect(p.ganancia_cop).toBeCloseTo(200, 10);
  });
});
