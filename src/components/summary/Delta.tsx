import { fmtPct } from '../../utils/format';
import { tone } from '../../utils/tone';

const SPOKEN = { pos: 'Sube ', neg: 'Baja ', zero: '' } as const;

export function Delta({ value, lead = false }: { value: number | null; lead?: boolean }) {
  if (value === null || !Number.isFinite(value)) return null;
  const direction = tone(value, fmtPct);
  return (
    <span className={`p-delta ${direction}${lead ? ' lead' : ''}`}>
      {direction !== 'zero' && <svg viewBox="0 0 8 8" aria-hidden="true"><path d={direction === 'pos' ? 'M4 1 7.5 7h-7z' : 'M4 7 .5 1h7z'} /></svg>}
      <span className="sr-only">{SPOKEN[direction]}</span>{fmtPct(Math.abs(value))}%
    </span>
  );
}
