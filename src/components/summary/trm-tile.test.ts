import { describe, expect, it } from 'vitest';
import { trmTileAriaLabel, trmTileLabel } from './trm-tile';

describe('trmTileLabel', () => {
  it('says there is no rate when the backend had none to use', () => {
    expect(trmTileLabel('ninguna', true)).toBe('TRM estimada');
    expect(trmTileLabel('ninguna', false)).toBe('TRM estimada');
  });

  it('names the last valuation when that is the rate the figures use', () => {
    expect(trmTileLabel('valuacion', true)).toBe('TRM de la última valuación');
  });

  it('tells a stored real rate from today\'s', () => {
    expect(trmTileLabel('viva', true)).toBe('TRM guardada');
    expect(trmTileLabel('viva', false)).toBe('TRM de hoy');
  });
});

describe('trmTileAriaLabel', () => {
  it('warns that there is no rate to read', () => {
    expect(trmTileAriaLabel('ninguna', true, '')).toBe('TRM estimada, no disponible');
  });

  it('reads the label and value for a rate the figures use', () => {
    expect(trmTileAriaLabel('viva', false, '$ 4.100')).toBe('TRM de hoy $ 4.100');
    expect(trmTileAriaLabel('valuacion', true, '$ 4.200')).toBe('TRM de la última valuación $ 4.200');
  });
});
