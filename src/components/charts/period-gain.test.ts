import { describe, expect, it } from 'vitest';
import { periodGainPct } from './period-gain';

describe('periodGainPct', () => {
  it('equals gain over contributed when the period starts empty', () => {
    expect(periodGainPct(0, 1542.85, 26476.77)).toBeCloseTo(1542.85 / 24933.92 * 100);
  });

  it('ignores contributions made during the period', () => {
    expect(periodGainPct(100, 150, 2050)).toBeCloseTo(2.5);
  });

  it('returns null without capital', () => {
    expect(periodGainPct(0, 0, 0)).toBeNull();
  });
});
