import { describe, expect, it } from 'vitest';
import { barLabel, periodLabel, periodToDateLabel, signedMoney } from './period-labels';
import { periodSummary } from './period-summary';

const ts = new Date(2026, 7, 5, 12).getTime();

describe('periodLabel', () => {
  it.each([
    ['year', '2026'],
    ['month', 'agosto de 2026'],
    ['week', 'semana del 5 ago'],
  ] as const)('%s', (period, expected) => {
    expect(periodLabel(ts, period)).toBe(expected);
  });
});

describe('barLabel', () => {
  it.each([
    ['year', '2026'],
    ['month', 'ago 26'],
    ['week', '5 ago'],
  ] as const)('%s', (period, expected) => {
    expect(barLabel(ts, period)).toBe(expected);
  });
});

describe('signedMoney', () => {
  it('puts the sign outside the unit and compacts the absolute value', () => {
    expect(signedMoney(1500, 'US$')).toBe('+US$ 1.500');
    expect(signedMoney(-25000, '$')).toBe('−$ 25,0k');
    expect(signedMoney(0, 'US$')).toBe('+US$ 0');
  });
});

describe('periodToDateLabel', () => {
  const row = (fecha: string, valor: number, invertido: number) => ({ fecha, valor, invertido, aportado_cop: invertido * 4000, trm: 4000 });
  const rows = [row('2026-07-10', 1000, 1000), row('2026-08-05', 1500, 1500), row('2026-08-20', 1520, 1500), row('2026-09-10', 1100, 1000)];

  it('labels the current period up to its last valuation', () => {
    expect(periodToDateLabel(periodSummary(rows, 'month').at(-1)!, 'month')).toBe('Septiembre al 10');
    expect(periodToDateLabel(periodSummary(rows, 'year').at(-1)!, 'year')).toBe('2026 a la fecha');
    expect(periodToDateLabel(periodSummary(rows, 'week').at(-1)!, 'week')).toMatch(/^Esta semana \(desde el 7 /);
  });

  it('writes the day without zero padding', () => {
    const single = [row('2026-09-03', 1000, 1000)];
    expect(periodToDateLabel(periodSummary(single, 'month').at(-1)!, 'month')).toBe('Septiembre al 3');
  });
});
