import { beforeEach, describe, expect, it } from 'vitest';
import { S } from '../../state/state.js';
import { todayLocal } from '../../utils/dates.js';
import { bucketStart, currentPeriodPoint, periodSummary } from './period-summary';

const row = (fecha: string, valor: number, invertido: number, aportado_cop = invertido * 4000, trm = 4000) => ({ fecha, valor, invertido, aportado_cop, trm });
const at = (year: number, month: number, day: number) => new Date(year, month - 1, day).getTime();

beforeEach(() => { S.trm = 4200; });

describe('periodSummary limits', () => {
  const months = Array.from({ length: 14 }, (_, index) => row(`${2025 + Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}-15`, 1000 + index, 1000));

  it('keeps the last 12 months and no longer flags the sliced-out first period', () => {
    const points = periodSummary(months, 'month');
    expect(points).toHaveLength(12);
    expect(points[0].fecha).toBe('2025-03-15');
    expect(points.some(point => point.first)).toBe(false);
    expect(points.some(point => point.gap)).toBe(false);
  });

  it('keeps every month when there are 12 or fewer', () => {
    const points = periodSummary(months.slice(0, 12), 'month');
    expect(points).toHaveLength(12);
    expect(points[0].first).toBe(true);
  });
});

describe('periodSummary exchange rate', () => {
  it('a row without TRM uses the current one', () => {
    const [point] = periodSummary([row('2026-01-15', 1000, 1000, 4_000_000, 0)], 'month');
    expect(point.trm).toBe(4200);
    expect(point.periodo_cop).toBeCloseTo(1000 * 4200 - 4_000_000);
  });

  it('the COP percentage follows a changing TRM against the capital at stake', () => {
    const points = periodSummary([row('2026-01-15', 1000, 1000, 4_000_000, 4000), row('2026-02-15', 1000, 1000, 4_000_000, 4400)], 'month');
    expect(points[0].periodo_cop_pct).toBe(0);
    expect(points[1].periodo_cop_pct).toBeCloseTo(10, 10);
    expect(points[1].periodo_pct).toBe(0);
  });
});

describe('periodSummary calendar edges', () => {
  it('a week that crosses the year end is one bucket starting on the Monday of 29 Dec', () => {
    const points = periodSummary([row('2025-12-30', 100, 100), row('2026-01-02', 110, 100), row('2026-01-05', 120, 100)], 'week');
    expect(points.map(point => point.ts)).toEqual([at(2025, 12, 29), at(2026, 1, 5)]);
    expect(points[0].fecha).toBe('2026-01-02');
    expect(points[1].periodo).toBeCloseTo(10);
  });

  it('a skipped year is a gap and the next year spans two', () => {
    const points = periodSummary([row('2024-06-01', 1000, 1000), row('2026-03-01', 1300, 1000)], 'year');
    expect(points.map(point => point.gap)).toEqual([false, true, false]);
    expect(points.map(point => new Date(point.ts).getFullYear())).toEqual([2024, 2025, 2026]);
    expect(points[2].span).toBe(2);
    expect(points[2].periodo).toBeCloseTo(300);
  });

  it('keeps every year instead of capping them like weeks and months', () => {
    const years = Array.from({ length: 15 }, (_, index) => row(`${2012 + index}-06-01`, 1000 + index, 1000));
    expect(periodSummary(years, 'year')).toHaveLength(15);
  });

  it('does not discard a first row that has value but nothing invested', () => {
    const points = periodSummary([row('2026-01-10', 50, 0), row('2026-02-10', 60, 0)], 'month');
    expect(points).toHaveLength(2);
    expect(points[0].first).toBe(true);
    expect(points[0].valor).toBe(50);
  });

  it('does not discard a first row that has invested capital but zero value', () => {
    expect(periodSummary([row('2026-01-10', 0, 100)], 'month')).toHaveLength(1);
  });

  it('leading all-zero rows do not open the first period', () => {
    const points = periodSummary([row('2026-01-10', 0, 0), row('2026-02-10', 500, 500)], 'month');
    expect(points).toHaveLength(1);
    expect(points[0].first).toBe(true);
    expect(points[0].periodo).toBe(0);
  });
});

describe('bucketStart', () => {
  const day = (date: string) => new Date(`${date}T12:00:00`).getTime();

  it('starts weeks on Monday and months on the 1st', () => {
    expect(new Date(bucketStart(day('2026-09-26'), 'week')).getDate()).toBe(21);
    expect(new Date(bucketStart(day('2026-09-26'), 'month')).getDate()).toBe(1);
  });
});

describe('periodSummary', () => {
  it('keeps the last snapshot per month and nets out contributions', () => {
    const rows = [
      row('2026-05-20', 0, 0),
      row('2026-06-01', 1000, 1000),
      row('2026-06-30', 1100, 1000),
      row('2026-07-10', 2100, 2000),
      row('2026-07-31', 2050, 2000),
    ];
    const points = periodSummary(rows, 'month');
    expect(points.map(point => point.fecha)).toEqual(['2026-06-30', '2026-07-31']);
    expect(points[0].periodo).toBeCloseTo(100);
    expect(points[1].periodo).toBeCloseTo(-50);
    expect(points[1].periodo_pct).toBeCloseTo(-50 / 2100 * 100);
    expect(points[1].periodo_cop).toBeCloseTo(-50 * 4000);
  });

  it('reflects exchange-rate moves in the COP gain only', () => {
    const points = periodSummary([row('2026-01-15', 1000, 1000, 4_000_000, 4000), row('2026-02-15', 1000, 1000, 4_000_000, 4400)], 'month');
    expect(points[1].periodo).toBe(0);
    expect(points[1].periodo_cop).toBeCloseTo(400_000);
  });

  it('limits weeks to the last 12 and groups years', () => {
    const weekly = Array.from({ length: 20 }, (_, index) => row(todayLocal(new Date(2026, 0, 5 + index * 7, 12)), 100 + index, 100));
    expect(periodSummary(weekly, 'week')).toHaveLength(12);
    expect(periodSummary(weekly, 'year')).toHaveLength(1);
  });
});

describe('period contribution and current period', () => {
  const rows = [row('2026-07-10', 1000, 1000), row('2026-08-05', 1500, 1500), row('2026-08-20', 1520, 1500), row('2026-09-10', 1100, 1000)];

  it('reports the net contribution of each period and flags the first one', () => {
    const points = periodSummary(rows, 'month');
    expect(points.map(point => point.aporte)).toEqual([1000, 500, -500]);
    expect(points.map(point => point.first)).toEqual([true, false, false]);
  });

  it('drops the first flag when the first week is sliced out of the last 12', () => {
    const weekly = Array.from({ length: 20 }, (_, index) => row(todayLocal(new Date(2026, 0, 5 + index * 7, 12)), 100, 100));
    const points = periodSummary(weekly, 'week');
    expect(points).toHaveLength(12);
    expect(points[0].fecha).toBe(weekly[8].fecha);
    expect(points.some(point => point.first)).toBe(false);
  });

  it('returns the current calendar period only when it already has a valuation', () => {
    const points = periodSummary(rows, 'month');
    expect(currentPeriodPoint(points, 'month', '2026-09-28')?.fecha).toBe('2026-09-10');
    expect(currentPeriodPoint(points, 'month', '2026-10-01')).toBeNull();
    expect(currentPeriodPoint(periodSummary(rows, 'year'), 'year', '2026-12-31')?.fecha).toBe('2026-09-10');
  });
});

describe('periods without a valuation', () => {

  it('leaves a gap and assigns the skipped gain to the next recorded period', () => {
    const points = periodSummary([row('2026-06-10', 1000, 1000), row('2026-06-30', 1050, 1000), row('2026-08-20', 1200, 1000)], 'month');
    expect(points.map(point => point.gap)).toEqual([false, true, false]);
    expect(new Date(points[1].ts).getMonth()).toBe(6);
    expect(points[2].span).toBe(2);
    expect(points[2].periodo).toBeCloseTo(150);
    expect(points[0].span).toBe(1);
  });

  it('counts the last 12 calendar weeks, not the last 12 recorded ones', () => {
    const weeks = Array.from({ length: 20 }, (_, index) => todayLocal(new Date(2026, 0, 5 + index * 7, 12)));
    const recorded = weeks.filter((_, index) => index % 2 === 0).map((fecha, index) => row(fecha, 100 + index, 100));
    const points = periodSummary(recorded, 'week');
    expect(points).toHaveLength(12);
    expect(points.filter(point => point.gap)).toHaveLength(6);
  });
});
