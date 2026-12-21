import { describe, expect, it } from 'vitest';
import { withTimestamps, zeroStop } from './hero-series';

const point = (eje: string) => ({
  fecha: `${eje}T09:30`, eje, valor: 1, aportado: 1, ganancia: 0, ganancia_cop: 0, trm: 4000, precio_cuota: 1,
  ganancia_periodo: 0, cambio_pct: null, cambio_cop_pct: null,
});

describe('withTimestamps', () => {
  it('places each point at noon of its axis date, not of its real date', () => {
    const [clamped] = withTimestamps([{ ...point('2026-05-15'), fecha: '2026-05-10' }]);
    expect(clamped.ts).toBe(new Date(2026, 4, 15, 12).getTime());
    expect(clamped.fecha).toBe('2026-05-10');
  });

  it('keeps every backend field', () => {
    expect(withTimestamps([point('2026-06-01')])[0]).toMatchObject({ ganancia_periodo: 0, trm: 4000 });
  });
});

describe('zeroStop', () => {
  it('returns a finite gradient stop when the chart is built inside a hidden tab', () => {
    expect(zeroStop(0, 0, 0)).toBe(0);
    expect(zeroStop(50, 0, 200)).toBe(0.25);
    expect(zeroStop(500, 0, 200)).toBe(1);
  });

  it('measures the zero line from the top of the plot area, not from the canvas edge', () => {
    expect(zeroStop(60, 10, 200)).toBe(0.25);
    expect(zeroStop(5, 10, 200)).toBe(0);
  });
});
