export type TrmSource = { cached: boolean; real: boolean };

export function trmTileLabel({ cached, real }: TrmSource) {
  if (!real) return 'TRM estimada';
  return cached ? 'TRM guardada' : 'TRM de hoy';
}

export function trmTileAriaLabel(source: TrmSource, formattedValue: string) {
  if (!source.real) return `TRM estimada, no disponible: valor de referencia ${formattedValue}`;
  return `${trmTileLabel(source)} ${formattedValue}`;
}
