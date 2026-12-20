import { describe, expect, it } from 'vitest';
import { quotaChangePct } from './quota-change';

describe('quotaChangePct', () => {
  it('returns the signed percentage change', () => {
    expect(quotaChangePct(1.1, 1)).toBeCloseTo(10);
    expect(quotaChangePct(0.9, 1)).toBeCloseTo(-10);
    expect(quotaChangePct(1, 1)).toBe(0);
  });
  it('returns 0 when there is no current price', () => {
    expect(quotaChangePct(5, 0)).toBe(0);
  });
});
