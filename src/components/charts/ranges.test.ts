import { describe, expect, it } from 'vitest';
import { filteredWithFill, rangeCutoff } from './ranges';

const at = (year: number, month: number, day: number) => new Date(year, month - 1, day).getTime();

describe('rangeCutoff', () => {
  const now = new Date(2026, 5, 15, 12);

  it.each([
    ['1M', new Date(2026, 4, 15)],
    ['3M', new Date(2026, 2, 15)],
    ['6M', new Date(2025, 11, 15)],
    ['1A', new Date(2025, 5, 15)],
  ])('%s counts calendar months back from now', (range, expected) => {
    expect(rangeCutoff(range, now)?.getTime()).toBe(expected.getTime());
  });

  it('clamps the day to the last day of the target month', () => {
    expect(rangeCutoff('1M', new Date(2026, 2, 31, 12))?.getTime()).toBe(at(2026, 2, 28));
    expect(rangeCutoff('1A', new Date(2028, 1, 29, 12))?.getTime()).toBe(at(2027, 2, 28));
  });

  it('crosses the year boundary', () => {
    expect(rangeCutoff('3M', new Date(2026, 1, 10))?.getTime()).toBe(at(2025, 11, 10));
  });

  it('counts weeks as exact 24h blocks', () => {
    expect(rangeCutoff('1W', now)?.getTime()).toBe(now.getTime() - 7 * 86400000);
    expect(rangeCutoff('2W', now)?.getTime()).toBe(now.getTime() - 14 * 86400000);
  });

  it('has no cutoff for "todo" or unknown ranges', () => {
    expect(rangeCutoff('todo', now)).toBeNull();
    expect(rangeCutoff('xyz', now)).toBeNull();
  });
});

describe('filteredWithFill', () => {
  const now = new Date(2026, 5, 15, 12);
  const rows = ['2026-04-01', '2026-05-10', '2026-05-20', '2026-06-01'].map(fecha => ({ fecha }));

  it('keeps the last row before the cutoff as backward fill and appends today', () => {
    expect(filteredWithFill('1M', rows, now).map(row => row.fecha)).toEqual(['2026-05-10', '2026-05-20', '2026-06-01', '2026-06-15']);
  });

  it('with no row inside the range falls back to the last known one', () => {
    expect(filteredWithFill('1W', rows, now).map(row => row.fecha)).toEqual(['2026-06-01', '2026-06-15']);
  });

  it('does not duplicate today when the last row is already today', () => {
    expect(filteredWithFill('todo', [...rows, { fecha: '2026-06-15' }], now)).toHaveLength(5);
  });

  it('returns nothing for an empty source', () => {
    expect(filteredWithFill('1M', [], now)).toEqual([]);
  });
});
