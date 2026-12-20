import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_META, S } from '../../state/state.js';
import { heroChange, heroGain, heroSeries, zeroStop, type HeroPoint } from './hero-series';

const at = (year: number, month: number, day: number) => new Date(year, month - 1, day).getTime();

describe('hero helpers', () => {
  it('measures the period gain without counting contributions or withdrawals', () => {
    const point = (ganancia: number, valor: number) => ({ ts: 0, fecha: '', valor, aportado: valor - ganancia, ganancia, ganancia_cop: 0, trm: 1 });
    expect(heroGain(point(300, 29000), point(1300, 23000))).toBe(1000);
    expect(heroGain(point(300, 29000), point(-200, 35000))).toBe(-500);
    expect(heroGain(undefined, point(300, 29000))).toBe(0);
  });

  it('returns a finite gradient stop when the chart is built inside a hidden tab', () => {
    expect(zeroStop(0, 0, 0)).toBe(0);
    expect(zeroStop(50, 0, 200)).toBe(0.25);
    expect(zeroStop(500, 0, 200)).toBe(1);
  });
});

describe('heroSeries over a real fund', () => {
  const now = new Date(2026, 5, 15, 12);
  const snapshot = (fecha: string, valor_total: number, trm = 4000) => ({ fecha, valor_total, precio_cuota: 1, cuotas_circ: valor_total, trm });
  const contribution = (fecha: string, monto: number) => ({ persona: 'Ana', tipo: 'aporte' as const, monto, cuotas: monto, precio_cuota_dia: 1, monto_cop: monto * 4000, trm_dia: 4000, fecha });

  beforeEach(() => {
    S.meta = { ...DEFAULT_META };
    S.trm = 4000;
    S.historial = [snapshot('2026-04-01', 1000), snapshot('2026-05-10', 1100), snapshot('2026-05-20', 1600), snapshot('2026-06-01', 1650)];
    S.movimientos = [contribution('2026-04-01', 1000), contribution('2026-05-20', 500)];
  });

  afterEach(() => {
    S.historial = [];
    S.movimientos = [];
  });

  it('clamps the backward-fill point to the range edge instead of its real date', () => {
    const points = heroSeries('1M', now);
    expect(points[0].fecha).toBe('2026-05-10');
    expect(points[0].ts).toBe(at(2026, 5, 15));
    expect(points[1].ts).toBe(new Date(2026, 4, 20, 12).getTime());
  });

  it('does not clamp when the series starts inside the range', () => {
    expect(heroSeries('todo', now)[0].ts).toBe(new Date('2026-04-01T12:00:00').getTime());
  });

  it('counts a contribution made mid-range as capital, not as gain', () => {
    const points = heroSeries('1M', now);
    const start = points[0];
    const end = points.at(-1)!;
    expect(end.fecha).toBe('2026-06-15');
    expect(end.valor - start.valor).toBe(550);
    expect(heroGain(start, end)).toBe(50);
    expect(heroChange(start, end)).toBeCloseTo(50 / 1600 * 100, 10);
  });
});

describe('heroChange', () => {
  const point = (valor: number, ganancia: number, ganancia_cop: number, trm = 4000): HeroPoint => ({ ts: 0, fecha: '', valor, aportado: valor - ganancia, ganancia, ganancia_cop, trm });

  it('is null for the same point, in USD and COP', () => {
    const only = point(1100, 100, 400_000);
    expect(heroChange(only, only)).toBeNull();
    expect(heroChange(only, only, 'cop')).toBeNull();
  });

  it('is null when either end is missing', () => {
    expect(heroChange(undefined, point(1, 0, 0))).toBeNull();
    expect(heroChange(point(1, 0, 0), undefined)).toBeNull();
  });

  it('measures USD and COP gain over the capital at stake', () => {
    const start = point(1100, 100, 400_000);
    const end = point(1650, 150, 900_000, 4200);
    expect(heroChange(start, end)).toBeCloseTo(50 / 1600 * 100, 10);
    expect(heroChange(start, end, 'cop')).toBeCloseTo(500_000 / (1650 * 4200 - 500_000) * 100, 10);
  });
});
