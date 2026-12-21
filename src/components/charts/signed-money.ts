import { compactCop, compactUsd, fmtSigned } from '../../utils/format';

export const signedMoney = (value: number, currency: 'usd' | 'cop') => fmtSigned(value, currency === 'usd' ? compactUsd : compactCop);
