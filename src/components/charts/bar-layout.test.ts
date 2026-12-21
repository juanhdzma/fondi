import { describe, expect, it } from 'vitest';
import { zeroAlignedRanges, fitBarThickness } from './bar-layout';

describe('zeroAlignedRanges', () => {
  const zeroAt = ({ min, max }: { min: number; max: number }) => -min / (max - min);

  it('puts zero at the same height on both axes and fits every value', () => {
    const [usd, cop] = zeroAlignedRanges([[100, -50, 20], [400_000, -100_000, 900_000]]);
    expect(zeroAt(usd)).toBeCloseTo(zeroAt(cop));
    expect(usd.min).toBeLessThanOrEqual(-50);
    expect(usd.max).toBeGreaterThanOrEqual(100);
    expect(cop.min).toBeLessThanOrEqual(-100_000);
    expect(cop.max).toBeGreaterThanOrEqual(900_000);
  });

  it('pins the headroom and the cap on the share below zero with concrete numbers', () => {
    expect(zeroAlignedRanges([[100, 0]])[0].max).toBeCloseTo(115, 6);
    const [capped] = zeroAlignedRanges([[1, -1000]]);
    expect(capped.min / (capped.max - capped.min)).toBeCloseTo(-0.9, 5);
  });

  it('starts at zero when nothing is negative', () => {
    for (const range of zeroAlignedRanges([[0, 10], [0, 40_000]])) expect(range.min).toBeCloseTo(0, 10);
  });

  it('keeps zero aligned and values inside when everything is negative', () => {
    const [usd, cop] = zeroAlignedRanges([[-10, -20], [-5000]]);
    expect(zeroAt(usd)).toBeCloseTo(zeroAt(cop));
    expect(usd.min).toBeLessThanOrEqual(-20);
    expect(cop.min).toBeLessThanOrEqual(-5000);
    expect(usd.max).toBeGreaterThan(0);
  });

  it.each([[[[], []]], [[[0, 0], [0]]]])('returns a finite non-empty range for %j', series => {
    for (const range of zeroAlignedRanges(series)) {
      expect(Number.isFinite(range.min) && Number.isFinite(range.max)).toBe(true);
      expect(range.max).toBeGreaterThan(range.min);
      expect(range.min).toBeCloseTo(0, 10);
    }
  });
});

describe('fitBarThickness', () => {
  it('shrinks bars to fit narrow charts and caps them on wide ones', () => {
    expect(fitBarThickness(1000, 4, 2, 34)).toBe(34);
    expect(fitBarThickness(320, 12, 2, 34)).toBe(9);
    expect(fitBarThickness(100, 50, 2, 34)).toBe(4);
  });
});
