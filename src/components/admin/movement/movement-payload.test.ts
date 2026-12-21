import { describe, expect, it } from 'vitest';
import { buildMovementPayload, conversionFields, missingAmount } from './movement-payload';

const base = {
  fecha: '2026-06-01T10:00', person: 'Ana', type: 'aporte', needsConversion: true, amountUsd: 100, conversionMode: 'cop' as const,
  amountCop: 400000, manualRate: 0, fundAfter: 1100, trm: 4000, totalWithdrawal: false,
};

describe('conversionFields', () => {
  it('names only the side the person typed', () => {
    expect(conversionFields('cop', 400000, 4100)).toEqual({ monto_cop: 400000 });
    expect(conversionFields('trm', 400000, 4100)).toEqual({ trm_dia: 4100 });
  });
});

describe('buildMovementPayload', () => {
  it('sends only what the person typed: the COP paid', () => {
    expect(buildMovementPayload(base)).toEqual({
      fecha: '2026-06-01T10:00', persona: 'Ana', tipo: 'aporte', monto: 100, monto_cop: 400000,
      fondo: { valor_total: 1100, trm: 4000 }, retiro_total: false,
    });
  });

  it('sends only the rate when the person chose to type the rate', () => {
    const payload = buildMovementPayload({ ...base, conversionMode: 'trm', manualRate: 4100 });
    expect(payload).toMatchObject({ trm_dia: 4100 });
    expect(payload).not.toHaveProperty('monto_cop');
  });

  it('leaves the date out so the backend stamps the current time', () => {
    expect(buildMovementPayload({ ...base, fecha: undefined })).not.toHaveProperty('fecha');
  });

  it('sends no conversion in a withdrawal and keeps the rate null when it is only an estimate', () => {
    const payload = buildMovementPayload({ ...base, type: 'retiro', needsConversion: false, trm: null, totalWithdrawal: true });
    expect(payload).not.toHaveProperty('monto_cop');
    expect(payload).not.toHaveProperty('trm_dia');
    expect(payload).toMatchObject({ fondo: { valor_total: 1100, trm: null }, retiro_total: true });
  });
});

describe('missingAmount', () => {
  const input = { needsConversion: true, amountUsd: 100, conversionMode: 'cop' as const, amountCop: 400000, manualRate: 0, fundAfter: '1.100' };

  it('accepts a complete form', () => {
    expect(missingAmount(input)).toBe('');
  });

  it.each([
    [{ amountUsd: 0 }, 'Ingresa el monto en USD'],
    [{ amountCop: 0 }, 'Ingresa el monto en COP'],
    [{ conversionMode: 'trm' as const }, 'Ingresa la TRM aplicada'],
    [{ fundAfter: '' }, 'Ingresa el valor del fondo después'],
  ])('asks for what is missing: %j', (over, message) => {
    expect(missingAmount({ ...input, ...over })).toBe(message);
  });

  it('does not ask for a conversion in a withdrawal', () => {
    expect(missingAmount({ ...input, needsConversion: false, amountCop: 0 })).toBe('');
  });
});
