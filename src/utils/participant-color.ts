import type { CSSProperties } from 'react';
import { participanteColor } from '../domain/computed.js';

export const participantColorStyle = (name: string) => ({ '--c': participanteColor(name) }) as CSSProperties;
