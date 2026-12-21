import { describe, expect, it } from 'vitest';
import type { PeriodPointData } from '../../state/state';
import { currentPeriodPoint, toPoints } from './period-points';

const point = (inicio: string, actual = false): PeriodPointData => ({
  valor: 0, invertido: 0, inicio, etiqueta: '', etiqueta_larga: '', etiqueta_actual: '', span_texto: '', periodo: 0,
  periodo_cop: 0, periodo_pct: null, aporte: 0, first: false, gap: false, actual,
});

describe('toPoints', () => {
  it('places each period at local noon of its first day, like every other chart timestamp', () => {
    expect(toPoints([point('2026-03-09')])[0].ts).toBe(new Date(2026, 2, 9, 12).getTime());
  });
});

describe('currentPeriodPoint', () => {
  it('returns the last point only when the backend flagged it as the current period', () => {
    const points = toPoints([point('2026-02-01'), point('2026-03-01', true)]);
    expect(currentPeriodPoint(points)).toBe(points[1]);
  });

  it('is null when the latest period is a past one or there are no points', () => {
    expect(currentPeriodPoint(toPoints([point('2026-02-01')]))).toBeNull();
    expect(currentPeriodPoint([])).toBeNull();
  });
});
