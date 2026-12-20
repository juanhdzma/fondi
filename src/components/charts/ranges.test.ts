import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_META, S } from '../../state/state.js';
import { rangeInfo, rangeLabel } from './ranges';

beforeEach(() => {
  S.meta = { ...DEFAULT_META };
});

describe('rangeInfo', () => {
  it('reads the ranges from the backend meta', () => {
    S.meta = { ...DEFAULT_META, rangos_hero: [{ valor: '9D', nombre: '9 días', corto: '9D', etiqueta: 'nueve días', frase: 'En nueve días' }] };
    expect(rangeInfo('9D')?.frase).toBe('En nueve días');
    expect(rangeLabel('9D')).toBe('nueve días');
  });

  it('labels the whole history as the whole period', () => {
    expect(rangeLabel('todo')).toBe('todo el período');
    expect(rangeLabel('1M')).toBe('1 mes');
  });

  it('echoes an unknown range instead of failing', () => {
    expect(rangeInfo('x')).toBeUndefined();
    expect(rangeLabel('x')).toBe('x');
  });
});
