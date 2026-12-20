import { compact, fmtSigned } from '../../utils/format.js';
import { formatTimestamp } from './timestamps';
import type { Period, PeriodPoint } from './period-summary';

const monthYearFormatter = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' });
const monthLongFormatter = new Intl.DateTimeFormat('es-CO', { month: 'long' });
const monthShortFormatter = new Intl.DateTimeFormat('es-CO', { month: 'short' });

const capitalize = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

export function periodLabel(ts: number, period: Period) {
  if (period === 'year') return String(new Date(ts).getFullYear());
  if (period === 'month') return monthYearFormatter.format(new Date(ts));
  return `semana del ${formatTimestamp(ts)}`;
}

export function periodToDateLabel(point: PeriodPoint, period: Period) {
  if (period === 'week') return `Esta semana (desde el ${formatTimestamp(point.ts)})`;
  if (period === 'year') return `${new Date(point.ts).getFullYear()} a la fecha`;
  return `${capitalize(monthLongFormatter.format(new Date(point.ts)))} al ${Number(point.fecha.slice(8, 10))}`;
}

export function barLabel(ts: number, period: Period) {
  const date = new Date(ts);
  if (period === 'year') return String(date.getFullYear());
  if (period === 'week') return formatTimestamp(ts);
  return `${monthShortFormatter.format(date).replace('.', '')} ${String(date.getFullYear()).slice(2)}`;
}

export const signedMoney = (value: number, unit: string) => fmtSigned(value, (abs: number) => `${unit} ${compact(abs)}`);
