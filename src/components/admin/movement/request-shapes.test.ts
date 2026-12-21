import { describe, expect, it } from 'vitest';
import shapes from '../../../../backend/tests/fixtures/request-shapes.json';
import { buildMovementPayload } from './movement-payload';

describe('request bodies', () => {
  it('the movement body carries exactly the fields the backend schema declares', () => {
    const payload = buildMovementPayload({
      fecha: '2026-06-01T10:30', person: 'Ana', type: 'aporte', needsConversion: true, amountUsd: 100, conversionMode: 'cop',
      amountCop: 400000, manualRate: 0, fundAfter: 1100, trm: 4000, totalWithdrawal: false,
    });

    expect(Object.keys(payload).filter(key => key !== 'trm_dia').sort()).toEqual(shapes.movimiento.campos.filter(key => key !== 'trm_dia'));
    expect(Object.keys(payload.fondo).sort()).toEqual(shapes.movimiento.fondo);
  });

  it('the exchange-rate mode sends trm_dia in place of monto_cop', () => {
    const payload = buildMovementPayload({
      fecha: undefined, person: 'Ana', type: 'aporte', needsConversion: true, amountUsd: 100, conversionMode: 'trm',
      amountCop: 0, manualRate: 4000, fundAfter: 1100, trm: null, totalWithdrawal: false,
    });

    expect(Object.keys(payload).sort()).toEqual(shapes.movimiento.campos.filter(key => key !== 'monto_cop' && key !== 'fecha'));
  });
});
