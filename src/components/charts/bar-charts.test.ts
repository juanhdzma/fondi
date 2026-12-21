// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gainChart, samePad, totalsChart } from './bar-charts';
import type { PeriodPoint } from './period-points';

const created = vi.hoisted(() => ({ configs: [] as Array<{ type: string; data: { datasets: Array<{ data: unknown[]; barThickness: number }> }; options: Record<string, any>; plugins: Array<{ id: string }> }> }));
vi.mock('chart.js/auto', () => ({ Chart: class { constructor(_canvas: unknown, config: (typeof created.configs)[number]) { created.configs.push(config); } destroy() {} } }));

const point = (over: Partial<PeriodPoint>): PeriodPoint => ({
  valor: 0, invertido: 0, inicio: '2026-01-01', etiqueta: 'ene', etiqueta_larga: 'enero', etiqueta_actual: '', span_texto: '', periodo: 0, periodo_cop: 0,
  periodo_pct: null, aporte: 0, first: false, gap: false, actual: false, ts: 0, ...over,
});

const canvas = () => Object.assign(document.createElement('canvas'), {});
beforeEach(() => { created.configs.length = 0; });

describe('totalsChart', () => {
  const points = [
    point({ first: true, invertido: 1000, valor: 1200 }),
    point({ invertido: 1000, valor: 900 }),
    point({ gap: true }),
    point({ invertido: -50, valor: 100 }),
  ];

  it('splits each bar into the capital kept, the gain above it and the loss below it', () => {
    totalsChart(canvas(), points, () => {});
    const [contributed, gain, loss] = created.configs[0].data.datasets.map(dataset => dataset.data);
    expect(contributed).toEqual([[0, 1000], [0, 900], null, [0, 0]]);
    expect(gain).toEqual([[1000, 1200], null, null, [0, 100]]);
    expect(loss).toEqual([null, [900, 1000], null, null]);
  });

  it('a period that ends exactly at what was contributed has neither gain nor loss bar', () => {
    totalsChart(canvas(), [point({ invertido: 500, valor: 500 })], () => {});
    const [contributed, gain, loss] = created.configs[0].data.datasets.map(dataset => dataset.data);
    expect([contributed, gain, loss]).toEqual([[[0, 500]], [null], [null]]);
  });

  it('draws no bars in a gap and lets the period chips and the layout sync run', () => {
    totalsChart(canvas(), points, () => {});
    expect(created.configs[0].plugins.map(plugin => plugin.id)).toEqual(['areaSync', 'periodChips']);
    expect(created.configs[0].options.events).toEqual([]);
    expect(created.configs[0].options.animation).toBe(false);
  });
});

describe('gainChart', () => {
  it('skips the first period and the gaps, and aligns zero on both axes', () => {
    gainChart(canvas(), [point({ first: true }), point({ periodo: 100, periodo_cop: 400_000 }), point({ gap: true }), point({ periodo: -20, periodo_cop: -80_000 })], () => {});
    const config = created.configs[0];
    const [usd, cop] = config.data.datasets.map(dataset => dataset.data);
    expect(usd).toEqual([null, 100, null, -20]);
    expect(cop).toEqual([null, 400_000, null, -80_000]);
    const { y, y1 } = config.options.scales;
    expect(-y.min / (y.max - y.min)).toBeCloseTo(-y1.min / (y1.max - y1.min));
  });
});

describe('samePad', () => {
  it('ignores sub-pixel differences', () => {
    expect(samePad({ left: 10, right: 5 }, { left: 10.4, right: 4.6 })).toBe(true);
    expect(samePad({ left: 10, right: 5 }, { left: 11, right: 5 })).toBe(false);
  });
});
