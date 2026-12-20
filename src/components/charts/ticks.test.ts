import { describe, expect, it } from 'vitest';
import { computeCalendarTicks } from './ticks';

const at = (year: number, month: number, day: number) => new Date(year, month - 1, day).getTime();

describe('computeCalendarTicks boundaries', () => {
  it('keeps the visible range boundaries as ticks', () => {
    const timestamps = [Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 20)];
    const ticks = computeCalendarTicks(timestamps);
    expect(ticks[0]).toBe(timestamps[0]);
    expect(ticks.at(-1)).toBe(timestamps[1]);
  });
});

describe('computeCalendarTicks by span', () => {
  const range = (from: [number, number, number], to: [number, number, number]) => [at(...from), at(...to)];

  it('is empty without timestamps', () => {
    expect(computeCalendarTicks([])).toEqual([]);
  });

  it('5 days: one tick per day', () => {
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 1, 6]))).toEqual([1, 2, 3, 4, 5, 6].map(day => at(2026, 1, day)));
  });

  it('10 days: every 4 days, closing on the last day', () => {
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 1, 11]))).toEqual([at(2026, 1, 1), at(2026, 1, 5), at(2026, 1, 11)]);
  });

  it('30 days: Mondays plus both boundaries', () => {
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 1, 31]))).toEqual([1, 5, 12, 19, 26, 31].map(day => at(2026, 1, day)));
  });

  it('200 days: the 1st of each month plus both boundaries', () => {
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 7, 20]))).toEqual([
      at(2026, 1, 1), at(2026, 2, 1), at(2026, 3, 1), at(2026, 4, 1), at(2026, 5, 1), at(2026, 6, 1), at(2026, 7, 1), at(2026, 7, 20),
    ]);
  });
});

describe('computeCalendarTicks thresholds', () => {
  const range = (from: [number, number, number], to: [number, number, number]) => [at(...from), at(...to)];
  const days = (...list: number[]) => list.map(day => at(2026, 1, day));

  it('8 days is still daily and 9 days switches to every 4 days', () => {
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 1, 9]))).toEqual(days(1, 2, 3, 4, 5, 6, 7, 8, 9));
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 1, 10]))).toEqual(days(1, 5, 10));
  });

  it('20 days is still every 4 days and 21 days switches to Mondays', () => {
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 1, 21]))).toEqual(days(1, 5, 9, 13, 17, 21));
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 1, 22]))).toEqual(days(1, 5, 12, 22));
  });

  it('150 days is still weekly and 151 days switches to months', () => {
    const weekly = computeCalendarTicks(range([2026, 1, 1], [2026, 5, 31]));
    expect(weekly).toContain(at(2026, 1, 12));
    expect(weekly.length).toBeGreaterThan(15);
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 6, 1]))).toEqual([1, 2, 3, 4, 5, 6].map(month => at(2026, month, 1)));
  });

  it('the 4 day gap decides whether the last Monday and the end stay apart', () => {
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 1, 30]))).toEqual(days(1, 5, 12, 19, 26, 30));
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 1, 29]))).toEqual(days(1, 5, 12, 19, 29));
  });

  it('a first Monday closer than 4 days to the start is replaced by the start', () => {
    expect(computeCalendarTicks(range([2026, 1, 2], [2026, 1, 29]))).toEqual(days(2, 12, 19, 29));
  });

  it('the 15 day gap decides whether the last month and the end stay apart', () => {
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 7, 10])).at(-2)).toBe(at(2026, 6, 1));
    expect(computeCalendarTicks(range([2026, 1, 1], [2026, 7, 16])).slice(-2)).toEqual([at(2026, 7, 1), at(2026, 7, 16)]);
  });
});
