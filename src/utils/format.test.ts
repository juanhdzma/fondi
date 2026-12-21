import { describe, expect, it } from 'vitest';
import { COP, compact, compactCop, compactUsd, fmt, fmt0, fmtN, fmtN0, fmtQuota, fmtRate, fmtRate0, fmtShare, fmtSigned, fmtSignedPct, fmtQuotaUsd, signStr } from './format';

describe('money formatting', () => {
  it('prefixes USD amounts with US$', () => {
    expect(fmt0(22484.52)).toBe('US$ 22.485');
    expect(fmt(1234.5)).toBe('US$ 1.234,50');
  });

  it('prefixes COP amounts with $', () => {
    expect(COP(48230000)).toBe('$ 48.230.000');
  });

  it('abbreviates large axis values', () => {
    expect(compact(12450)).toBe('12,5k');
    expect(compact(950)).toBe('950');
    expect(compact(5034871)).toBe('5,0M');
    expect(compact(1_000_000)).toBe('1,0M');
    expect(compact(999_999)).toBe('1.000,0k');
    expect(compact(9999)).toBe('9.999');
    expect(compact(10_000)).toBe('10,0k');
  });
});

describe('signed formatting', () => {
  it('prefixes the sign and formats the absolute value', () => {
    expect(fmtSigned(1234.5, fmt)).toBe('+US$ 1.234,50');
    expect(fmtSigned(-1234.5, fmt)).toBe('−US$ 1.234,50');
    expect(fmtSigned(-48230000, COP)).toBe('−$ 48.230.000');
  });

  it('treats zero as positive', () => {
    expect(fmtSigned(0, fmt)).toBe('+US$ 0,00');
    expect(fmtSignedPct(0)).toBe('+0,00%');
  });

  it('treats null as zero instead of printing NaN', () => {
    expect(fmtSigned(null as unknown as number, fmt)).toBe('+US$ 0,00');
    expect(fmtSignedPct(null as unknown as number)).toBe('+0,00%');
  });

  it('formats signed percentages', () => {
    expect(fmtSignedPct(3.456)).toBe('+3,46%');
    expect(fmtSignedPct(-12.5)).toBe('−12,50%');
  });

  it('formats the share price with four decimals', () => {
    expect(fmtQuotaUsd(1.16258)).toBe('US$ 1,1626');
  });
});

describe('plain numbers', () => {
  it('fmtShare rounds a share to whole percent', () => {
    expect(fmtShare(33.4)).toBe('33%');
    expect(fmtShare(66.6)).toBe('67%');
  });

  it('fmtN and fmtN0 turn null and undefined into 0', () => {
    expect(fmtN(null)).toBe('0,00');
    expect(fmtN(undefined)).toBe('0,00');
    expect(fmtN0(null)).toBe('0');
    expect(fmtN(1234.5)).toBe('1.234,50');
    expect(fmtN0('1234.6' as unknown as number)).toBe('1.235');
  });

  it('fmtQuota always shows four decimals', () => {
    expect(fmtQuota(1.16258)).toBe('1,1626');
    expect(fmtQuota(2)).toBe('2,0000');
  });

  it('signStr treats zero as positive and uses the true minus sign', () => {
    expect(signStr(0)).toBe('+');
    expect(signStr(0.0001)).toBe('+');
    expect(signStr(-0.0001)).toBe('−');
  });
});

describe('compact money and rates', () => {
  it('prefixes the currency once', () => {
    expect(compactUsd(12500)).toBe('US$ 12,5k');
    expect(compactCop(2_500_000)).toBe('$ 2,5M');
    expect(fmtRate(3987.5)).toBe('$ 3.987,50');
    expect(fmtRate0(3987.5)).toBe('$ 3.988');
    expect(fmtRate(null)).toBe('$ 0,00');
  });
});
