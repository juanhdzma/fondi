import { describe, expect, it } from 'vitest';
import { barLabel, periodLabel, periodToDateLabel, signedMoney } from './period-labels';
import { toPoints } from './period-points';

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
  const at = (inicio: string, fecha: string) => toPoints([{
    fecha, valor: 1000, invertido: 1000, aportado_cop: 4000000, trm: 4000, inicio, periodo: 0, periodo_cop: 0,
    periodo_pct: null, periodo_cop_pct: null, aporte: 0, first: true, gap: false, span: 1, actual: true,
  }])[0];

  it('labels the current period up to its last valuation', () => {
    expect(periodToDateLabel(at('2026-09-01', '2026-09-10'), 'month')).toBe('Septiembre al 10');
    expect(periodToDateLabel(at('2026-01-01', '2026-09-10'), 'year')).toBe('2026 a la fecha');
    expect(periodToDateLabel(at('2026-09-07', '2026-09-10'), 'week')).toMatch(/^Esta semana \(desde el 7 /);
  });

  it('writes the day without zero padding', () => {
    expect(periodToDateLabel(at('2026-09-01', '2026-09-03'), 'month')).toBe('Septiembre al 3');
  });
});
