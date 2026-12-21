import type { HeroPointData } from '../../state/state';
import { toTimestamp } from '../../utils/dates';

export type HeroPoint = HeroPointData & { ts: number };

export const withTimestamps = (points: HeroPointData[]): HeroPoint[] =>
  points.map(point => ({ ...point, ts: toTimestamp(point.eje) }));

export function zeroStop(zeroPixel: number, top: number, height: number) {
  return height > 0 ? Math.min(1, Math.max(0, (zeroPixel - top) / height)) : 0;
}
