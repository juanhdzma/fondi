import { describe, expect, it } from 'vitest';
import { trmTileAriaLabel, trmTileLabel } from './trm-tile';

describe('trmTileLabel', () => {
  it('shows the fallback as an estimate, even when it came from the cached path', () => {
    expect(trmTileLabel({ cached: true, real: false })).toBe('TRM estimada');
    expect(trmTileLabel({ cached: false, real: false })).toBe('TRM estimada');
  });

  it('tells a stored real rate from today\'s', () => {
    expect(trmTileLabel({ cached: true, real: true })).toBe('TRM guardada');
    expect(trmTileLabel({ cached: false, real: true })).toBe('TRM de hoy');
  });
});

describe('trmTileAriaLabel', () => {
  it('warns that the figure is only a reference when the rate is not real', () => {
    expect(trmTileAriaLabel({ cached: true, real: false }, '$ 4.000')).toBe('TRM estimada, no disponible: valor de referencia $ 4.000');
  });

  it('reads the label and value for a real rate', () => {
    expect(trmTileAriaLabel({ cached: false, real: true }, '$ 4.100')).toBe('TRM de hoy $ 4.100');
  });
});
