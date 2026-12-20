import type { Period, PeriodPointData } from '../../state/state.js';

export type { Period };
export type PeriodPoint = PeriodPointData & { ts: number };

const startOf = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).getTime();
};

export const toPoints = (data: PeriodPointData[]): PeriodPoint[] => data.map(point => ({ ...point, ts: startOf(point.inicio) }));

export const currentPeriodPoint = (points: PeriodPoint[]) => (points.at(-1)?.actual ? points.at(-1)! : null);
