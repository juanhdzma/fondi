import { fmtDateShort, todayLocal } from '../../utils/dates.js';

export const DAY_MS = 86400000;

export const toTimestamp = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`).getTime();

export function formatTimestamp(timestamp: number) {
  return fmtDateShort(todayLocal(new Date(timestamp)));
}
