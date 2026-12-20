import type { CSSProperties } from 'react';
import { PARTICIPANT_COLORS } from '../state/config.js';
import { S } from '../state/state.js';

export const participantColor = (name: string) => {
  const position = S.participantes.find(participant => participant.nombre === name)?.posicion ?? 0;
  return PARTICIPANT_COLORS[position % PARTICIPANT_COLORS.length];
};

export const participantColorStyle = (name: string) => ({ '--c': participantColor(name) }) as CSSProperties;
