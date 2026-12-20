import { describe, expect, it } from 'vitest';
import type { PeriodPointData } from '../../state/state.js';
import { currentPeriodPoint, toPoints } from './period-points';

const point = (inicio: string, actual = false): PeriodPointData => ({
  fecha: inicio, valor: 0, invertido: 0, aportado_cop: 0, trm: 4000, inicio, periodo: 0, periodo_cop: 0,
  periodo_pct: null, periodo_cop_pct: null, aporte: 0, first: false, gap: false, span: 1, actual,
});

describe('toPoints', () => {
  it('places each period at local midnight of its first day', () => {
    expect(toPoints([point('2026-03-09')])[0].ts).toBe(new Date(2026, 2, 9).getTime());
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
