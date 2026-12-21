import { fmtDay } from '../../utils/dates';

export { toTimestamp } from '../../utils/dates';

export const DAY_MS = 86400000;

export const formatTimestamp = (timestamp: number) => fmtDay(new Date(timestamp));
