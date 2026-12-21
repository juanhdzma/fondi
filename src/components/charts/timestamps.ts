import { fmtDay } from '../../utils/dates';

export const DAY_MS = 86400000;

export const toTimestamp = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`).getTime();

export const formatTimestamp = (timestamp: number) => fmtDay(new Date(timestamp));
