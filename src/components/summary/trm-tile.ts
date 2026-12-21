import type { FundSummary } from '../../state/state';

type Origin = FundSummary['trm_origen'];

export function trmTileLabel(origin: Origin, cached: boolean) {
  if (origin === 'ninguna') return 'TRM estimada';
  if (origin === 'valuacion') return 'TRM de la última valuación';
  return cached ? 'TRM guardada' : 'TRM de hoy';
}

export function trmTileAriaLabel(origin: Origin, cached: boolean, formattedValue: string) {
  if (origin === 'ninguna') return 'TRM estimada, no disponible';
  return `${trmTileLabel(origin, cached)} ${formattedValue}`;
}
