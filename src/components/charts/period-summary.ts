import { S } from '../../state/state.js';
import { todayLocal } from '../../utils/dates.js';
import { periodGainPct } from './period-gain';
import { toTimestamp } from './timestamps';

const RECENT_PERIODS = 12;

export const CHART_PERIODS = [['week', 'Semana'], ['month', 'Mes'], ['year', 'Año']] as const;
export type Period = typeof CHART_PERIODS[number][0];
const PERIOD_LIMIT: Record<Period, number> = { week: RECENT_PERIODS, month: RECENT_PERIODS, year: Infinity };

export type ParticipantRow = { fecha: string; valor: number; invertido: number; aportado_cop: number; trm: number };
export type PeriodPoint = ParticipantRow & { ts: number; periodo: number; periodo_cop: number; periodo_pct: number | null; periodo_cop_pct: number | null; aporte: number; first: boolean; gap: boolean; span: number };

export function bucketStart(ts: number, grain: Period) {
  const date = new Date(ts);
  if (grain === 'year') return new Date(date.getFullYear(), 0, 1).getTime();
  if (grain === 'month') return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - (date.getDay() + 6) % 7).getTime();
}

function nextBucket(ts: number, period: Period) {
  const date = new Date(ts);
  if (period === 'year') return new Date(date.getFullYear() + 1, 0, 1).getTime();
  if (period === 'month') return new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7).getTime();
}

const gapPoint = (ts: number): PeriodPoint => ({ fecha: '', valor: 0, invertido: 0, aportado_cop: 0, trm: 0, ts, periodo: 0, periodo_cop: 0, periodo_pct: null, periodo_cop_pct: null, aporte: 0, first: false, gap: true, span: 0 });

// Último snapshot de cada período y su ganancia contra el período anterior, sin contar aportes:
// diferencia de (valor - aportado), en USD y en COP. El primer período arranca de ganancia 0.
// Un período sin valuación queda como hueco (`gap`) para que el eje siga el calendario; la
// ganancia de ese tramo cae en el siguiente período registrado, que lleva `span` > 1.
export function periodSummary(rows: ParticipantRow[], period: Period): PeriodPoint[] {
  const lastByBucket = new Map<number, ParticipantRow>();
  for (const row of rows) {
    if (!lastByBucket.size && !row.valor && !row.invertido) continue;
    lastByBucket.set(bucketStart(toTimestamp(row.fecha), period), row);
  }
  let previous = { usd: 0, cop: 0, invertido: 0, ts: 0 };
  const points: PeriodPoint[] = [];
  for (const [ts, row] of lastByBucket) {
    let span = 1;
    if (points.length) for (let missing = nextBucket(previous.ts, period); missing < ts; missing = nextBucket(missing, period)) {
      points.push(gapPoint(missing));
      span += 1;
    }
    const trm = row.trm || S.trm || 1;
    const gain = { usd: row.valor - row.invertido, cop: row.valor * trm - row.aportado_cop };
    points.push({
      ...row,
      trm,
      ts,
      periodo: gain.usd - previous.usd,
      periodo_cop: gain.cop - previous.cop,
      periodo_pct: periodGainPct(previous.usd, gain.usd, row.valor),
      periodo_cop_pct: periodGainPct(previous.cop, gain.cop, row.valor * trm),
      aporte: row.invertido - previous.invertido,
      first: !points.length,
      gap: false,
      span,
    });
    previous = { ...gain, invertido: row.invertido, ts };
  }
  return points.slice(-PERIOD_LIMIT[period]);
}

// El período calendario en curso (esta semana, este mes o este año hasta hoy): su último snapshot,
// o null si todavía no hay valuación en él, para no presentar el período anterior como el actual.
export function currentPeriodPoint(points: PeriodPoint[], period: Period, today = todayLocal()) {
  const last = points.at(-1);
  return last && last.ts === bucketStart(toTimestamp(today), period) ? last : null;
}
