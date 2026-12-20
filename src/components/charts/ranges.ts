import { todayLocal } from '../../utils/dates.js';
import { DAY_MS } from './timestamps';

export const RANGES = [
  ['1W', '1 semana', '1S'],
  ['2W', '2 semanas', '2S'],
  ['1M', '1 mes', '1M'],
  ['3M', '3 meses', '3M'],
  ['6M', '6 meses', '6M'],
  ['1A', '1 año', '1A'],
  ['todo', 'Todo', 'Todo'],
] as const;

export const RANGE_LABELS = Object.fromEntries(
  RANGES.map(([value, label]) => [value, value === 'todo' ? 'todo el período' : label]),
) as Record<string, string>;

type Row = { fecha: string };

export function rangeCutoff(range: string, now = new Date()) {
  const days = (value: number) => new Date(now.getTime() - value * DAY_MS);
  const months = (value: number) => {
    const lastDay = new Date(now.getFullYear(), now.getMonth() - value + 1, 0).getDate();
    return new Date(now.getFullYear(), now.getMonth() - value, Math.min(now.getDate(), lastDay));
  };
  const cutoffs: Record<string, Date | null> = {
    '1W': days(7),
    '2W': days(14),
    '1M': months(1),
    '3M': months(3),
    '6M': months(6),
    '1A': months(12),
    todo: null,
  };
  return cutoffs[range] ?? null;
}

export function filteredWithFill<T extends Row>(range: string, source: T[], now = new Date()) {
  const cutoff = rangeCutoff(range, now);
  const raw = cutoff
    ? source.filter(row => new Date(`${row.fecha.split('T')[0]}T12:00:00`) >= cutoff)
    : source;
  if (!source.length) return [];

  let result = [...raw];
  const firstIndex = raw.length ? source.findIndex(row => row === raw[0]) : source.length;
  if (firstIndex > 0) result = [source[firstIndex - 1], ...result];

  const last = result.at(-1);
  const today = todayLocal(now);
  if (last && last.fecha.split('T')[0] < today) result.push({ ...last, fecha: today });
  return result;
}
