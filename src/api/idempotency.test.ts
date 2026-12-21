import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { S } from '../state/state';
import { inits, json, serve, stubNetwork } from '../test/network-stub';
import { fetchTRM, postFondo, postMovimiento, postParticipante, verifyAdmin } from './backend';

let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
  S.trm = null;
  S.trmReal = false;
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
    expect(await fetchTRM()).toEqual({ cached: true, real: true });
    expect(S.trm).toBe(4321);
  });

  it('is dropped at a week and the browser falls back to the estimated 4000', async () => {
    store.set('fondi:last-trm', JSON.stringify({ trm: 4321, at: Date.now() - 7 * 24 * 3600 * 1000 - 1000 }));
    failTrm();
    expect(await fetchTRM()).toEqual({ cached: true, real: false });
    expect(S.trm).toBe(4000);
    expect(S.trmReal).toBe(false);
  });

  it('an entry without a date is ignored', async () => {
    store.set('fondi:last-trm', JSON.stringify({ trm: 4321 }));
    failTrm();
    expect((await fetchTRM()).real).toBe(false);
  });
});

describe('idempotent writes', () => {
  const keyOf = (index: number) => inits[index].headers['Idempotency-Key'];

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
    let attempt = 0;
    stubNetwork(() => {
      if (++attempt === 1) throw new TypeError('Failed to fetch');
      return json({ ok: true }, 201);
    });

    await expect(postMovimiento({ monto: 5 }, 'k')).rejects.toThrow(TypeError);
    await postMovimiento({ monto: 5 }, 'k');

    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('any HTTP answer closes the attempt: the next identical save is a new write with a new key', async () => {
    stubNetwork(() => json({ ok: true }, 201));
    await postMovimiento({ monto: 5 }, 'k');
    await postMovimiento({ monto: 5 }, 'k');
    expect(keyOf(1)).not.toBe(keyOf(0));

    stubNetwork(() => json({ detail: 'Monto: inválido' }, 400));
    await expect(postFondo({ v: 1 }, 'k')).rejects.toThrow();
    await expect(postFondo({ v: 1 }, 'k')).rejects.toThrow();
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it('a different payload never reuses the key of a dropped attempt', async () => {
    let attempt = 0;
    stubNetwork(() => {
      if (++attempt === 1) throw new TypeError('Failed to fetch');
      return json({ ok: true }, 201);
    });

    await expect(postMovimiento({ monto: 5 }, 'k')).rejects.toThrow();
    await postMovimiento({ monto: 6 }, 'k');

    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it('a key older than the backend remembers is replaced', async () => {
    vi.useFakeTimers();
    let attempt = 0;
    stubNetwork(() => {
      if (++attempt === 1) throw new TypeError('Failed to fetch');
      return json({ ok: true }, 201);
    });

    await expect(postMovimiento({ monto: 5 }, 'k')).rejects.toThrow();
    vi.advanceTimersByTime(10 * 60 * 1000);
    await postMovimiento({ monto: 5 }, 'k');
    vi.useRealTimers();

    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it('verifyAdmin and the import send no key', async () => {
    stubNetwork(() => json({ ok: true }));
    await verifyAdmin('k');
    expect(inits[0].headers).not.toHaveProperty('Idempotency-Key');
  });
});
