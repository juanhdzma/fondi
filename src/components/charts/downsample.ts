const MAX_LINE_POINTS = 150;

// Largest-Triangle-Three-Buckets: por encima del presupuesto, deja en cada tramo el snapshot real
// que más forma aporta (picos y valles incluidos), así la línea no se aplana y cada punto
// seleccionable sigue diciendo lo que el fondo valía ese día.
export function downsample<T extends { ts: number }>(points: T[], value: (point: T) => number, budget = MAX_LINE_POINTS) {
  if (budget < 3 || points.length <= budget) return points;
  const kept = [points[0]];
  const size = (points.length - 2) / (budget - 2);
  let previous = points[0];
  for (let bucket = 0; bucket < budget - 2; bucket++) {
    const start = Math.floor(bucket * size) + 1;
    const end = Math.floor((bucket + 1) * size) + 1;
    const next = points.slice(end, Math.min(Math.floor((bucket + 2) * size) + 1, points.length - 1));
    const target = next.length ? next : [points[points.length - 1]];
    const avgTs = target.reduce((sum, point) => sum + point.ts, 0) / target.length;
    const avgValue = target.reduce((sum, point) => sum + value(point), 0) / target.length;
    let best = points[start];
    let bestArea = -1;
    for (const point of points.slice(start, end)) {
      const area = Math.abs((previous.ts - avgTs) * (value(point) - value(previous)) - (previous.ts - point.ts) * (avgValue - value(previous)));
      if (area > bestArea) [best, bestArea] = [point, area];
    }
    kept.push(best);
    previous = best;
  }
  kept.push(points[points.length - 1]);
  return kept;
}
