import { historialGananciaFondo, historialParaGrafica } from '../../domain/computed.js';
import type { FundSnapshot } from '../../state/state.js';
import { downsample } from './downsample';
import { periodGainPct } from './period-gain';
import { filteredWithFill, rangeCutoff } from './ranges';
import { toTimestamp } from './timestamps';

export type HeroPoint = { ts: number; fecha: string; valor: number; aportado: number; ganancia: number; ganancia_cop: number; trm: number };

export function heroChange(start: HeroPoint | undefined, end: HeroPoint | undefined, currency: 'usd' | 'cop' = 'usd') {
  if (!start || !end || start === end) return null;
  return currency === 'usd'
    ? periodGainPct(start.ganancia, end.ganancia, end.valor)
    : periodGainPct(start.ganancia_cop, end.ganancia_cop, end.valor * end.trm);
}

// Lo que el fondo ganó entre dos puntos: la diferencia de ganancia acumulada, así un aporte o
// un retiro en el medio no cuenta como ganancia ni como pérdida.
export function heroGain(start: HeroPoint | undefined, end: HeroPoint | undefined) {
  return start && end ? end.ganancia - start.ganancia : 0;
}

export function heroSeries(range: string, now = new Date()): HeroPoint[] {
  // historialParaGrafica está tipado para FundSnapshot[] pero filtra cualquier fila con `fecha`.
  const gainRows = historialGananciaFondo() as unknown as FundSnapshot[];
  const rows = filteredWithFill(range, historialParaGrafica(gainRows) as unknown as Omit<HeroPoint, 'ts'>[], now);
  const cutoff = rangeCutoff(range, now)?.getTime();
  const points = rows.map((row, index) => {
    const value = toTimestamp(row.fecha);
    return { ...row, ts: index === 0 && cutoff && value < cutoff ? cutoff : value };
  });
  return downsample(points, point => point.ganancia);
}

export function zeroStop(zeroPixel: number, top: number, height: number) {
  return height > 0 ? Math.min(1, Math.max(0, (zeroPixel - top) / height)) : 0;
}
