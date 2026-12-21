import { describe, expect, it } from 'vitest';
import { fundHint, movementHint } from './preview-hints';

const fund = { precio_cuota: 1.1, cambio_pct: 10, primer_registro: false };

describe('fundHint', () => {
  it('stays empty until a value is typed', () => {
    expect(fundHint(0, fund, '')).toBe('');
  });

  it('shows the backend error when the preview is rejected', () => {
    expect(fundHint(100, null, 'No hay cuotas en circulación — registra primero un aporte')).toContain('No hay cuotas');
  });

  it('announces the first record at the backend price', () => {
    expect(fundHint(500, { precio_cuota: 1, cambio_pct: 0, primer_registro: true }, '')).toMatch(/^Primer registro — cuota inicial = /);
  });

  it('shows the new share price and its change', () => {
    expect(fundHint(110, fund, '')).toMatch(/^Nueva cuota → .*\(\+10[,.]0+%\)$/);
  });
});

describe('movementHint', () => {
  const preview = { precio_antes: 1, cuotas: 5, cuotas_nuevas: 15, precio_despues: 1.2, cambio_precio_pct: 20, participacion_antes_pct: 0, participacion_despues_pct: 30, aviso: null, nota: null };

  it('shows the price after the movement and its change', () => {
    expect(movementHint(preview, '')).toMatch(/^Nueva cuota → .*\(\+20[,.]0+%\)$/);
  });

  it('falls back to the backend error, or nothing', () => {
    expect(movementHint(null, 'Ana tiene 5.0000 cuotas y el retiro pide 10.0000')).toContain('Ana tiene');
    expect(movementHint(null, '')).toBe('');
  });
});
