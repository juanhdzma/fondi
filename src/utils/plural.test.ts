import { describe, expect, it } from 'vitest';
import { pluralize } from './plural';

describe('pluralize', () => {
  it('uses the singular only for exactly one', () => {
    expect(pluralize(1, 'activo', 'activos')).toBe('1 activo');
    expect(pluralize(0, 'activo', 'activos')).toBe('0 activos');
    expect(pluralize(2, 'oculto', 'ocultos')).toBe('2 ocultos');
  });
});
