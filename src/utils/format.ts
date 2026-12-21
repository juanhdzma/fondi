// Built once: Chart.js calls several of these from tick and tooltip callbacks on every frame.
const NF2 = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NF1 = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const NF0 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const NF4 = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

export const fmt = (usd: number) => 'US$ ' + NF2.format(usd);
export const fmt0 = (usd: number) => 'US$ ' + NF0.format(usd);
export const fmtN = (n: number | null | undefined) => NF2.format(Number(n || 0));
const fmtN0 = (n: number | null | undefined) => NF0.format(Number(n || 0));
export const fmtPct = fmtN;
export const fmtQuota = (n: number) => NF4.format(n);
export const COP = (n: number) => '$ ' + NF0.format(n);
const signStr = (n: number) => n >= 0 ? '+' : '−';
export const compact = (n: number) => Math.abs(n) >= 1e6 ? NF1.format(n / 1e6) + 'M' : Math.abs(n) >= 1e4 ? NF1.format(n / 1e3) + 'k' : NF0.format(n);
export const compactUsd = (n: number) => `US$ ${compact(n)}`;
export const compactCop = (n: number) => `$ ${compact(n)}`;
export const fmtRate = (n: number | null | undefined) => `$ ${fmtN(n)}`;
export const fmtRate0 = (n: number | null | undefined) => `$ ${fmtN0(n)}`;
// A value that prints as zero (-0,004 as "0,00") is zero: no minus sign and no color.
export const isShownZero = (value: number, formatter: (n: number) => string) => !/[1-9]/.test(formatter(Math.abs(value)));
export const fmtSigned = (value: number, formatter: (n: number) => string) =>
  `${isShownZero(value, formatter) ? '+' : signStr(value)}${formatter(Math.abs(value))}`;
export const fmtShare = (n: number) => `${NF0.format(n)}%`;
export const fmtSignedPct = (value: number) => `${fmtSigned(value, fmtPct)}%`;
export const fmtQuotaUsd = (value: number) => `US$ ${fmtQuota(value)}`;

export const signedMoney = (value: number, currency: 'usd' | 'cop') => fmtSigned(value, currency === 'usd' ? compactUsd : compactCop);
