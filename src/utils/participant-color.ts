import type { CSSProperties } from 'react';
import { PARTICIPANT_COLOR_COUNT } from '../state/config';
import { S } from '../state/state';

const participantColor = (name: string) => {
  const position = S.participantes.find(participant => participant.nombre === name)?.posicion;
  if (position === null) return 'var(--muted)';
  return `var(--participant-${((position ?? 0) % PARTICIPANT_COLOR_COUNT) + 1})`;
};

export const participantColorStyle = (name: string) => ({ '--c': participantColor(name) }) as CSSProperties;
