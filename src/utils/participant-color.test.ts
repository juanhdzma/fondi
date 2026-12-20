import { beforeEach, describe, expect, it } from 'vitest';
import { PARTICIPANT_COLORS } from '../state/config.js';
import { S, type Participant } from '../state/state.js';
import { participantColorStyle } from './participant-color';

const person = (nombre: string, posicion: number | null): Participant => ({ nombre, activo: true, oculto: posicion === null, cuotas: 1, valor_actual: 1, posicion });

beforeEach(() => { S.participantes = []; });

describe('participantColorStyle', () => {
  it('exposes the participant color through the --c variable, by the backend position', () => {
    S.participantes = [person('Ana', 0), person('Beto', 1)];
    expect(participantColorStyle('Ana')).toEqual({ '--c': PARTICIPANT_COLORS[0] });
    expect(participantColorStyle('Beto')).toEqual({ '--c': PARTICIPANT_COLORS[1] });
  });

  it('wraps around the palette when there are more participants than colors', () => {
    S.participantes = [person('Ana', PARTICIPANT_COLORS.length + 2)];
    expect(participantColorStyle('Ana')).toEqual({ '--c': PARTICIPANT_COLORS[2] });
  });

  it('gives hidden and unknown names the first color', () => {
    S.participantes = [person('Oculta', null)];
    expect(participantColorStyle('Oculta')).toEqual({ '--c': PARTICIPANT_COLORS[0] });
    expect(participantColorStyle('Nadie')).toEqual({ '--c': PARTICIPANT_COLORS[0] });
  });
});
