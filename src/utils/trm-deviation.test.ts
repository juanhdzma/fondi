import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_META, S } from '../state/state.js';
import { exceedsTrmWarning, trmDeviation } from './trm-deviation';

afterEach(() => { S.meta = { ...DEFAULT_META }; });

describe('trmDeviation', () => {
  it('is the absolute relative distance to the reference rate', () => {
    expect(trmDeviation(4600, 4000)).toBeCloseTo(0.15, 10);
    expect(trmDeviation(3400, 4000)).toBeCloseTo(0.15, 10);
  });

  it('is 0 without a rate or without a real reference', () => {
    expect(trmDeviation(0, 4000)).toBe(0);
    expect(trmDeviation(4000, null)).toBe(0);
    expect(trmDeviation(4000, 0)).toBe(0);
  });
});

describe('exceedsTrmWarning', () => {
  it('uses the backend threshold: 14.9% passes and 15.1% warns', () => {
    expect(exceedsTrmWarning(trmDeviation(4000 * 1.149, 4000))).toBe(false);
    expect(exceedsTrmWarning(trmDeviation(4000 * 1.151, 4000))).toBe(true);
    expect(exceedsTrmWarning(trmDeviation(4000 * 0.849, 4000))).toBe(true);
  });

  it('exactly at the threshold does not warn', () => {
    expect(exceedsTrmWarning(0.15)).toBe(false);
  });

  it('follows a changed threshold from S.meta', () => {
    S.meta = { ...S.meta, trm_desviacion_aviso: 0.05 };
    expect(exceedsTrmWarning(0.06)).toBe(true);
  });
});
