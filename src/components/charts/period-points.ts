import type { PeriodPointData } from '../../state/state';
import { toTimestamp } from '../../utils/dates';

export type PeriodPoint = PeriodPointData & { ts: number };

export const toPoints = (data: PeriodPointData[]): PeriodPoint[] => data.map(point => ({ ...point, ts: toTimestamp(point.inicio) }));

export const currentPeriodPoint = (points: PeriodPoint[]) => (points.at(-1)?.actual ? points.at(-1)! : null);
