import { beforeEach, describe, expect, it } from 'vitest';
import { PARTICIPANT_COLOR_COUNT } from '../state/config';
import { S, type Participant } from '../state/state';
import { participantColorStyle } from './participant-color';

const person = (nombre: string, posicion: number | null): Participant => ({
  nombre, activo: true, oculto: posicion === null, elegible: posicion !== null, cuotas: 1, valor_actual: 1, posicion, retiro_total: null,
});

beforeEach(() => { S.participantes = []; });

describe('participantColorStyle', () => {
  it('exposes the participant color through the --c variable, by the backend position', () => {
    S.participantes = [person('Ana', 0), person('Beto', 1)];
    expect(participantColorStyle('Ana')).toEqual({ '--c': 'var(--participant-1)' });
    expect(participantColorStyle('Beto')).toEqual({ '--c': 'var(--participant-2)' });
  });

  it('paints a hidden person with the neutral color instead of the first one\'s', () => {
    S.participantes = [person('Ana', 0), person('Beto', null)];
    expect(participantColorStyle('Beto')).toEqual({ '--c': 'var(--muted)' });
    expect(participantColorStyle('Ana')).toEqual({ '--c': 'var(--participant-1)' });
  });

  it('wraps around the palette when there are more participants than colors', () => {
    S.participantes = [person('Ana', PARTICIPANT_COLOR_COUNT + 2)];
    expect(participantColorStyle('Ana')).toEqual({ '--c': 'var(--participant-3)' });
  });

  it('gives a name nobody knows yet the first color', () => {
    S.participantes = [person('Oculta', null)];
    expect(participantColorStyle('Nadie')).toEqual({ '--c': 'var(--participant-1)' });
  });
});
