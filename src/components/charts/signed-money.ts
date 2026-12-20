import { compact, fmtSigned } from '../../utils/format';

export const signedMoney = (value: number, unit: string) => fmtSigned(value, (abs: number) => `${unit} ${compact(abs)}`);
