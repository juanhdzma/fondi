// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_META, S } from '../../state/state';
import { HeroChart } from './HeroChart';
import type { HeroPoint } from './hero-series';

const charts = vi.hoisted(() => ({ made: [] as any[] }));
vi.mock('chart.js/auto', () => ({
  Chart: class {
    config: any;
    active: unknown[] = [];
    setActiveElements = vi.fn((elements: unknown[]) => { this.active = elements; });
    update = vi.fn();
    destroy = vi.fn();
    getDatasetMeta = () => ({ data: [] });
    constructor(_canvas: unknown, config: unknown) { this.config = config; charts.made.push(this); }
  },
}));

const point = (index: number, gain: number): HeroPoint => ({
  fecha: `2026-03-0${index + 1}`, eje: `2026-03-0${index + 1}`, ganancia_periodo: gain, cambio_pct: gain, ts: new Date(`2026-03-0${index + 1}T12:00:00`).getTime(),
});
const points = [point(0, 0), point(1, 50), point(2, -20)];

beforeEach(() => {
  charts.made.length = 0;
  S.meta = { ...EMPTY_META, rangos_hero: [{ valor: '1M', nombre: '1 mes', corto: '1M', etiqueta: 'un mes', frase: 'En el último mes' }] };
});
afterEach(cleanup);

const show = (onHover = vi.fn(), list = points) => {
  render(<HeroChart range="1M" points={list} onHover={onHover} />);
  return { onHover, area: screen.queryByRole('group', { name: /Ganancia del fondo en el período/ })! };
};

describe('HeroChart', () => {
  it('shows an empty state instead of a chart when there are no points', () => {
    show(vi.fn(), []);
    expect(screen.getByText('Sin historial')).toBeTruthy();
    expect(charts.made).toHaveLength(0);
  });

  it('summarizes the period for screen readers with the same phrase as the page', () => {
    show();
    expect(document.getElementById('chart-hero-summary')?.textContent).toBe('En el último mes el fondo perdió US$ 20.');
  });

  it('reports the hovered point from the chart and null when nothing is under the pointer', () => {
    const { onHover } = show();
    charts.made[0].config.options.onHover(null, [{ index: 1 }]);
    expect(onHover).toHaveBeenLastCalledWith(points[1]);
    charts.made[0].config.options.onHover(null, []);
    expect(onHover).toHaveBeenLastCalledWith(null);
  });

  it.each([
    [['ArrowRight'], 0], [['ArrowLeft'], 2], [['Home'], 0], [['End'], 2], [['ArrowRight', 'ArrowRight'], 1], [['End', 'ArrowRight'], 2], [['Home', 'ArrowLeft'], 0],
  ])('the keys %j land on point %i', (keys, expected) => {
    const { onHover, area } = show();
    for (const key of keys) fireEvent.keyDown(area, { key });
    expect(onHover).toHaveBeenLastCalledWith(points[expected], true);
  });

  it('Escape and leaving the group clear the selection', () => {
    const { onHover, area } = show();
    fireEvent.keyDown(area, { key: 'End' });
    fireEvent.keyDown(area, { key: 'Escape' });
    expect(onHover).toHaveBeenLastCalledWith(null, true);
    fireEvent.keyDown(area, { key: 'Home' });
    fireEvent.blur(area);
    expect(onHover).toHaveBeenLastCalledWith(null, true);
  });

  it('other keys do nothing', () => {
    const { onHover, area } = show();
    fireEvent.keyDown(area, { key: 'a' });
    expect(onHover).not.toHaveBeenCalled();
  });

  it('draws the line from the gain of the period and rebuilds the chart when the points change', () => {
    const { onHover } = show();
    expect(charts.made[0].config.data.datasets[0].data.map((p: { y: number }) => p.y)).toEqual([0, 50, -20]);
    cleanup();
    render(<HeroChart range="1M" points={[point(0, 0), point(1, 70)]} onHover={onHover} />);
    expect(charts.made).toHaveLength(2);
    expect(charts.made[0].destroy).toHaveBeenCalled();
  });

  describe('the documented chart rules', () => {
    beforeEach(() => {
      document.documentElement.style.setProperty('--pos', '#00aa00');
      document.documentElement.style.setProperty('--neg', '#aa0000');
    });
    afterEach(() => {
      document.documentElement.style.removeProperty('--pos');
      document.documentElement.style.removeProperty('--neg');
    });
    const scaleOf = (list: HeroPoint[]) => {
      cleanup();
      show(vi.fn(), list);
      return charts.made.at(-1).config.options.scales.y;
    };

    it('starts the y axis at 0 when the period never went negative and ends it at 0 when it never went positive', () => {
      expect(scaleOf([point(0, 0), point(1, 50)])).toMatchObject({ suggestedMin: 0 });
      expect(scaleOf([point(0, 0), point(1, 50)]).suggestedMax).toBeGreaterThan(50);
      expect(scaleOf([point(0, 0), point(1, -50)])).toMatchObject({ suggestedMax: 0 });
      expect(scaleOf([point(0, 0), point(1, -50)]).suggestedMin).toBeLessThan(-50);
      const mixed = scaleOf(points);
      expect(mixed.suggestedMin).toBeLessThan(-20);
      expect(mixed.suggestedMax).toBeGreaterThan(50);
    });

    it('draws without animation and with straight segments', () => {
      show();
      const { config } = charts.made[0];
      expect(config.options.animation).toBe(false);
      expect(config.data.datasets[0].tension).toBe(0);
    });

    it('paints the hovered point green above zero and red below it', () => {
      show();
      const { pointHoverBackgroundColor } = charts.made[0].config.data.datasets[0];
      expect(pointHoverBackgroundColor({ parsed: { y: 1 } })).toBe('#00aa00');
      expect(pointHoverBackgroundColor({ parsed: { y: -1 } })).toBe('#aa0000');
    });

    it('splits the line and the fill at the zero pixel with one gradient', () => {
      show();
      const { borderColor } = charts.made[0].config.data.datasets[0];
      const stops: Array<[number, string]> = [];
      const chart = {
        ctx: { createLinearGradient: () => ({ addColorStop: (at: number, color: string) => stops.push([at, color]) }) },
        chartArea: { top: 10, bottom: 210, height: 200 },
        scales: { y: { getPixelForValue: () => 60 } },
      };
      borderColor({ chart });
      expect(stops).toEqual([[0, 'rgba(0, 170, 0, 1)'], [0.25, 'rgba(0, 170, 0, 1)'], [0.25, 'rgba(170, 0, 0, 1)'], [1, 'rgba(170, 0, 0, 1)']]);
    });

    it('has no gradient to draw before the chart has an area', () => {
      show();
      expect(charts.made[0].config.data.datasets[0].borderColor({ chart: { chartArea: undefined } })).toBe('transparent');
    });
  });
});
