import type { CSSProperties } from 'react';
import { PARTICIPANT_COLOR_COUNT } from '../state/config';
import { S } from '../state/state';

export const participantColor = (name: string) => {
  const position = S.participantes.find(participant => participant.nombre === name)?.posicion ?? 0;
  return `var(--participant-${(position % PARTICIPANT_COLOR_COUNT) + 1})`;
};

export const participantColorStyle = (name: string) => ({ '--c': participantColor(name) }) as CSSProperties;
