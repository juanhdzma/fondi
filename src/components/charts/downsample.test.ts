import { describe, expect, it } from 'vitest';
import { downsample } from './downsample';

describe('downsample defaults', () => {
  it('leaves series under the budget untouched', () => {
    const points = [1, 2, 3, 4].map(ts => ({ ts, valor: ts }));
    expect(downsample(points, point => point.valor, 10)).toBe(points);
  });

  it('caps the line at 150 points by default', () => {
    const points = Array.from({ length: 400 }, (_, index) => ({ ts: index, valor: index }));
    expect(downsample(points, point => point.valor)).toHaveLength(150);
  });

  it('keeps real points, the endpoints and a sharp valley when over budget', () => {
    const points = Array.from({ length: 100 }, (_, index) => ({ ts: index, valor: index === 57 ? -500 : 100 }));
    const kept = downsample(points, point => point.valor, 10);
    expect(kept).toHaveLength(10);
    expect(kept[0]).toBe(points[0]);
    expect(kept.at(-1)).toBe(points[99]);
    expect(kept.every(point => points.includes(point))).toBe(true);
    expect(kept.some(point => point.valor === -500)).toBe(true);
  });
});

describe('downsample peaks and valleys', () => {
  it('keeps both a spike and a valley, whichever way the triangle is oriented', () => {
    const points = Array.from({ length: 100 }, (_, index) => ({ ts: index, valor: index === 25 ? 600 : index === 75 ? -400 : 100 }));
    const kept = downsample(points, point => point.valor, 10);
    expect(kept.some(point => point.valor === 600)).toBe(true);
    expect(kept.some(point => point.valor === -400)).toBe(true);
  });
});

describe('downsample budget', () => {
  const series = (length: number) => Array.from({ length }, (_, index) => ({ ts: index, valor: Math.sin(index) * 100 }));
  const value = (point: { valor: number }) => point.valor;

  it('a series exactly at the budget is returned as is', () => {
    const points = series(10);
    expect(downsample(points, value, 10)).toBe(points);
  });

  it('one point over the budget is reduced to exactly the budget', () => {
    expect(downsample(series(11), value, 10)).toHaveLength(10);
  });

  it.each([[1000, 150], [151, 150], [60, 20]])('%i points with budget %i keep exactly the budget', (length, budget) => {
    const kept = downsample(series(length), value, budget);
    expect(kept).toHaveLength(budget);
    expect(new Set(kept.map(point => point.ts)).size).toBe(budget);
  });

  it('a budget under 3 does nothing', () => {
    const points = series(50);
    expect(downsample(points, value, 2)).toBe(points);
  });
});
