import { describe, expect, it } from 'vitest';
import backendDomainTests from '../../../backend/tests/test_domain.py?raw';
import { resetState } from '../../domain/test-utils.js';
import { buildMovementPayload, insufficientSharesMessage, movementAmountsError, withdrawAllPrefill } from './movement-payload';

resetState();

const contribution = {
  fecha: '2026-06-10T09:30', person: 'Ana', type: 'aporte' as const, amountUsd: 100,
  exchange: { amountCOP: 400000, exchangeRate: 4000 }, fundAfter: 1100, trm: 4100, totalWithdrawal: false,
};

describe('buildMovementPayload', () => {
  it('sends the COP cost, the applied rate and the real TRM for a contribution', () => {
    expect(buildMovementPayload(contribution)).toEqual({
      fecha: '2026-06-10T09:30', persona: 'Ana', tipo: 'aporte', monto: 100,
      monto_cop: 400000, trm_dia: 4000,
      fondo: { valor_total: 1100, trm: 4100 },
      retiro_total: false,
    });
  });

  it('sends a null TRM when only the hardcoded fallback is known', () => {
    expect(buildMovementPayload({ ...contribution, trm: null }).fondo).toEqual({ valor_total: 1100, trm: null });
  });

  it('leaves the COP fields out of a withdrawal', () => {
    const payload = buildMovementPayload({ ...contribution, type: 'retiro', fundAfter: 900 });
    expect(payload).toEqual({
      fecha: '2026-06-10T09:30', persona: 'Ana', tipo: 'retiro', monto: 100,
      fondo: { valor_total: 900, trm: 4100 },
      retiro_total: false,
    });
    expect(payload).not.toHaveProperty('monto_cop');
    expect(payload).not.toHaveProperty('trm_dia');
  });

  it('flags a full withdrawal', () => {
    expect(buildMovementPayload({ ...contribution, type: 'retiro', totalWithdrawal: true }).retiro_total).toBe(true);
  });
});

describe('movementAmountsError', () => {
  const base = {
    type: 'retiro' as const, amountUsd: 100, exchange: { amountCOP: 0, exchangeRate: 0 }, conversionMode: 'cop' as const,
    fundAfter: '900', totalAfter: 900, totalWithdrawal: false, person: 'Ana', personShares: 20, sharesOutstanding: 100,
  };

  it('accepts a withdrawal within the balance', () => {
    expect(movementAmountsError(base)).toBe('');
  });

  it('requires a positive USD amount', () => {
    expect(movementAmountsError({ ...base, amountUsd: 0 })).toBe('Ingresa el monto en USD');
  });

  it('asks for the COP amount or the rate depending on the conversion mode', () => {
    const contributionInput = { ...base, type: 'aporte' as const };
    expect(movementAmountsError(contributionInput)).toBe('Ingresa el monto en COP');
    expect(movementAmountsError({ ...contributionInput, conversionMode: 'trm' })).toBe('Ingresa la TRM aplicada');
    expect(movementAmountsError({ ...contributionInput, exchange: { amountCOP: 4e5, exchangeRate: 4000 } })).toBe('');
  });

  it('asks for the fund value after the movement, and rejects a negative one', () => {
    expect(movementAmountsError({ ...base, fundAfter: '' })).toBe('Ingresa el valor del fondo después');
    expect(movementAmountsError({ ...base, fundAfter: '-5', totalAfter: -5 })).toBe('Ingresa el valor del fondo después');
  });

  it('rejects a withdrawal above the person shares with the same wording as the backend', () => {
    expect(movementAmountsError({ ...base, personShares: 5 })).toBe('Ana tiene 5.0000 cuotas y el retiro pide 10.0000');
  });

  it('allows withdrawing exactly all the shares and skips the check on a full withdrawal', () => {
    expect(movementAmountsError({ ...base, personShares: 10 })).toBe('');
    expect(movementAmountsError({ ...base, personShares: 5, totalWithdrawal: true })).toBe('');
  });
});

describe('insufficientSharesMessage', () => {
  it('matches the sentence that the backend asserts in test_domain.py', () => {
    const backendSentence = backendDomainTests.match(/match=r"(Ana tiene [^"]+)"/)?.[1];
    expect(backendSentence).toBeDefined();
    expect(insufficientSharesMessage('Ana', 10, 10.5)).toBe(backendSentence);
  });
});

describe('withdrawAllPrefill', () => {
  it('prefills the balance and the fund value left after the withdrawal', () => {
    expect(withdrawAllPrefill(250.5, 1000)).toEqual({ usd: '250,50', fundAfter: '749,50' });
  });

  it('never leaves a negative fund value', () => {
    expect(withdrawAllPrefill(1200, 1000).fundAfter).toBe('0,00');
  });
});
