import { describe, expect, it } from 'vitest';
import { PARTICIPANT_COLORS } from '../state/config.js';
import { S, type Movement } from '../state/state.js';
import { mov, resetState } from '../domain/test-utils.js';
import { participantColorStyle } from './participant-color';

resetState();

describe('participantColorStyle', () => {
  it('exposes the participant color through the --c variable', () => {
    S.participantesLog = [{ fecha: '2026-01-01', nombre: 'Ana', accion: 'agregar' }];
    S.movimientos = [mov('Ana', 'aporte', 100, 100, '2026-01-02', { monto_cop: 0, trm_dia: 0 }) as Movement];
    expect(participantColorStyle('Ana')).toEqual({ '--c': PARTICIPANT_COLORS[0] });
  });
});
