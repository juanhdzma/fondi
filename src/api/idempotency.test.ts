import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { S } from '../state/state';
import { inits, json, serve, stubNetwork } from '../test/network-stub';
import { UnknownOutcomeError } from '../utils/error-message';
import { fetchTRM, postFondo, postMovimiento, postParticipante, verifyAdmin } from './backend';

let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
  S.trm = null;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the cached rate', () => {
  const failTrm = () => serve({ trm: Promise.reject(new TypeError('Failed to fetch')) });

  it('is used while it is younger than a week', async () => {
    store.set('fondi:last-trm', JSON.stringify({ trm: 4321, at: Date.now() - 6 * 24 * 3600 * 1000 }));
    failTrm();
    expect(await fetchTRM()).toEqual({ cached: true });
    expect(S.trm).toBe(4321);
  });

  it('is dropped at a week and the browser has no rate of its own', async () => {
    store.set('fondi:last-trm', JSON.stringify({ trm: 4321, at: Date.now() - 7 * 24 * 3600 * 1000 - 1000 }));
    failTrm();
    expect(await fetchTRM()).toEqual({ cached: true });
    expect(S.trm).toBeNull();
  });

  it.each([[0], [-5]])('a cached rate of %i is never used', async trm => {
    store.set('fondi:last-trm', JSON.stringify({ trm, at: Date.now() }));
    failTrm();
    await fetchTRM();
    expect(S.trm).toBeNull();
  });

  it('a rate exactly a week old is still used and one millisecond older is not', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 20) });
    store.set('fondi:last-trm', JSON.stringify({ trm: 4321, at: Date.now() - 7 * 24 * 3600 * 1000 }));
    failTrm();
    await fetchTRM();
    expect(S.trm).toBe(4321);

    store.set('fondi:last-trm', JSON.stringify({ trm: 4321, at: Date.now() - 7 * 24 * 3600 * 1000 - 1 }));
    await fetchTRM();
    expect(S.trm).toBeNull();
  });

  it('an entry without a date is ignored', async () => {
    store.set('fondi:last-trm', JSON.stringify({ trm: 4321 }));
    failTrm();
    await fetchTRM();
    expect(S.trm).toBeNull();
  });
});

describe('idempotent writes', () => {
  const keyOf = (index: number) => inits[index].headers['Idempotency-Key'];
  const dropFirst = (second: () => Response | Promise<Response> = () => json({ ok: true }, 201)) => {
    let attempt = 0;
    stubNetwork(() => {
      if (++attempt === 1) throw new TypeError('Failed to fetch');
      return second();
    });
  };

  beforeEach(() => {
    S.meta = { ...S.meta, idempotencia_reuso_s: 540 };
  });

  it.each([
    ['postMovimiento', () => postMovimiento({ a: 1 }, 'k')],
    ['postFondo', () => postFondo({ a: 1 }, 'k')],
    ['postParticipante', () => postParticipante({ a: 1 }, 'k')],
  ])('%s sends an Idempotency-Key', async (_, call) => {
    stubNetwork(() => json({ ok: true }, 201));
    await call();
    expect(keyOf(0)).toMatch(/^[0-9a-f]{32}$/);
  });

  it('retrying the same payload after the connection dropped reuses the key, so the backend does not insert twice', async () => {
    dropFirst();

    await expect(postMovimiento({ monto: 5 }, 'k')).rejects.toBeInstanceOf(UnknownOutcomeError);
    await postMovimiento({ monto: 5 }, 'k');

    expect(keyOf(1)).toBe(keyOf(0));
  });

  it.each([500, 502, 503, 504])('a %i may come after the backend wrote: the retry keeps the key', async status => {
    let attempt = 0;
    stubNetwork(() => (++attempt === 1 ? json({ detail: 'Bad gateway' }, status) : json({ ok: true }, 201)));

    await expect(postFondo({ v: 1 }, 'k')).rejects.toBeInstanceOf(UnknownOutcomeError);
    await postFondo({ v: 1 }, 'k');

    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('a 2xx whose body cannot be read is an unknown outcome too: the retry keeps the key', async () => {
    let attempt = 0;
    stubNetwork(() => (++attempt === 1 ? new Response('not json', { status: 201 }) : json({ ok: true }, 201)));

    await expect(postMovimiento({ monto: 5 }, 'k')).rejects.toBeInstanceOf(UnknownOutcomeError);
    await postMovimiento({ monto: 5 }, 'k');

    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('a 4xx refusal closes the attempt: nothing was written, so the corrected retry is a new write', async () => {
    stubNetwork(() => json({ detail: 'Monto: inválido' }, 400));
    await expect(postFondo({ v: 1 }, 'k')).rejects.toThrow('Monto: inválido');
    await expect(postFondo({ v: 1 }, 'k')).rejects.toThrow();
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it('a readable success closes the attempt', async () => {
    stubNetwork(() => json({ ok: true }, 201));
    await postMovimiento({ monto: 5 }, 'k');
    await postMovimiento({ monto: 5 }, 'k');
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it('the retry keeps the key even when the body changed meanwhile (the rate moved): it can never insert twice', async () => {
    dropFirst();

    await expect(postMovimiento({ monto: 5, fondo: { trm: 4000 } }, 'k')).rejects.toBeInstanceOf(UnknownOutcomeError);
    await postMovimiento({ monto: 5, fondo: { trm: 4010 } }, 'k');

    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('a 409 closes the attempt: the next save after reviewing the history gets a new key', async () => {
    let attempt = 0;
    stubNetwork(() => {
      if (++attempt === 1) throw new TypeError('Failed to fetch');
      return attempt === 2 ? json({ detail: 'revisa el historial' }, 409) : json({ ok: true }, 201);
    });

    await expect(postMovimiento({ monto: 5 }, 'k')).rejects.toBeInstanceOf(UnknownOutcomeError);
    await expect(postMovimiento({ monto: 6 }, 'k')).rejects.toThrow('revisa el historial');
    await postMovimiento({ monto: 6 }, 'k');

    expect(keyOf(1)).toBe(keyOf(0));
    expect(keyOf(2)).not.toBe(keyOf(1));
  });

  it('attempts are per path: a dropped movement does not lend its key to a participant save', async () => {
    dropFirst();
    await expect(postMovimiento({ monto: 5 }, 'k')).rejects.toThrow();
    const dropped = keyOf(0);
    stubNetwork(() => json({ ok: true }, 201));
    await postParticipante({ nombre: 'Ana', accion: 'ocultar' }, 'k');

    expect(keyOf(0)).not.toBe(dropped);

    await postMovimiento({ monto: 5 }, 'k');
    expect(keyOf(1)).toBe(dropped);
  });

  it('the key is kept for the window the backend announces and replaced after it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    dropFirst();
    await expect(postMovimiento({ monto: 5 }, 'k')).rejects.toThrow();
    const kept = keyOf(0);
    vi.advanceTimersByTime(540_000 - 1);
    stubNetwork(() => json({ ok: true }, 201));
    await postMovimiento({ monto: 5 }, 'k');
    expect(keyOf(0)).toBe(kept);

    dropFirst();
    await expect(postMovimiento({ monto: 7 }, 'k')).rejects.toThrow();
    const expired = keyOf(0);
    vi.advanceTimersByTime(540_000);
    stubNetwork(() => json({ ok: true }, 201));
    await postMovimiento({ monto: 7 }, 'k');
    expect(keyOf(0)).not.toBe(expired);
  });

  it('verifyAdmin and the import send no key and keep their plain errors', async () => {
    stubNetwork(() => json({ ok: true }));
    await verifyAdmin('k');
    expect(inits[0].headers).not.toHaveProperty('Idempotency-Key');

    stubNetwork(() => { throw new TypeError('Failed to fetch'); });
    await expect(verifyAdmin('k')).rejects.toBeInstanceOf(TypeError);
  });
});
