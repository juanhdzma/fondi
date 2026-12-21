import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_FUND, EMPTY_META, EMPTY_SUMMARY, S } from '../state/state';
import { fetchAll, fetchFundPreview, fetchMovementPreview, postImportXlsx, postMovimiento } from './backend';
import { calls, HERO, inits, json, serve, stubNetwork, trmBody } from '../test/network-stub';

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  S.trm = null;
  S.trmReal = false;
  S.meta = { ...EMPTY_META };
  S.resumen = EMPTY_SUMMARY;
  S.fondo = EMPTY_FUND;
  S.hero = {};
});

afterEach(() => vi.unstubAllGlobals());

describe('overlapping loads', () => {
  it('a slow load that started first does not overwrite the figures of the one that started last', async () => {
    const old = { ...EMPTY_SUMMARY, valor_total: 1 };
    const fresh = { ...EMPTY_SUMMARY, valor_total: 2 };
    let release: (reply: Response) => void = () => {};
    let resumenCalls = 0;
    stubNetwork(url => {
      if (url.includes('/api/resumen')) return ++resumenCalls === 1 ? new Promise<Response>(resolve => { release = resolve; }) : json(fresh);
      if (url.includes('/api/grafica/hero')) return json(HERO);
      if (url.includes('/api/participantes')) return json([]);
      return json({ ahora: '2026-06-10T09:30', fondo: {}, meta: EMPTY_META, avisos: [], participantes_resumen: '' });
    });

    const first = fetchAll({ trm: false });
    await vi.waitFor(() => expect(resumenCalls).toBe(1));
    await fetchAll({ trm: false });
    release(json(old));
    await first;

    expect(S.resumen.valor_total).toBe(2);
  });
});

describe('a superseded load that fails', () => {
  it('is marked superseded with no error so it cannot paint over the fresh data', async () => {
    let fail: (error: Error) => void = () => {};
    let resumenCalls = 0;
    stubNetwork(url => {
      if (url.includes('/api/resumen')) return ++resumenCalls === 1 ? new Promise<Response>((_, reject) => { fail = reject; }) : json(EMPTY_SUMMARY);
      if (url.includes('/api/grafica/hero')) return json(HERO);
      if (url.includes('/api/participantes')) return json([]);
      return json({ ahora: '2026-06-10T09:30', fondo: {}, meta: EMPTY_META, avisos: [], participantes_resumen: '' });
    });

    const first = fetchAll({ trm: false });
    await vi.waitFor(() => expect(resumenCalls).toBe(1));
    const second = await fetchAll({ trm: false });
    fail(new TypeError('Failed to fetch'));

    expect(await first).toMatchObject({ error: null, superseded: true });
    expect(second).toMatchObject({ error: null, superseded: false });
  });

  it('a superseded load that succeeds is marked too', async () => {
    serve();
    const [first, second] = await Promise.all([fetchAll({ trm: false }), fetchAll({ trm: false })]);

    expect([first.superseded, second.superseded]).toEqual([true, false]);
  });
});

describe('fetchAll and the summary', () => {
  const resumen = { ...EMPTY_SUMMARY, tiene_valuacion: true, valor_total: 1234 };
  const resumenCall = () => calls.find(url => url.includes('/api/resumen'));

  it('stores the summary the backend computes', async () => {
    serve({ resumen });
    await fetchAll({ trm: false });
    expect(S.resumen).toEqual(resumen);
  });

  it('shows the figures at once and asks again with the real rate once it settles', async () => {
    serve({ trm: trmBody(4100), resumen });
    const onTrm = vi.fn();
    const result = await fetchAll({ onTrm });
    expect(calls.filter(url => url.includes('/api/resumen'))[0]).toMatch(/\/api\/resumen$/);
    await result.trm;
    await vi.waitFor(() => expect(onTrm).toHaveBeenCalledTimes(1));
    expect(calls.filter(url => url.includes('/api/resumen')).at(-1)).toMatch(/\/api\/resumen\?trm=4100$/);
    expect(calls.filter(url => url.includes('/api/grafica/hero')).at(-1)).toMatch(/\?trm=4100$/);
  });

  it('does not wait for a slow rate to give back the figures', async () => {
    serve({ trm: () => new Promise(() => {}), resumen });
    const result = await fetchAll();
    expect(result.error).toBeNull();
    expect(S.resumen).toEqual(resumen);
  });

  it('does not ask twice when the settled rate is the one already in use', async () => {
    serve({ trm: trmBody(3950), resumen });
    S.trm = 3950;
    S.trmReal = true;
    const result = await fetchAll();
    await result.trm;
    await Promise.resolve();
    expect(calls.filter(url => url.includes('/api/resumen'))).toHaveLength(1);
  });

  it('never sends the emergency rate: the backend uses the one of the last valuation', async () => {
    serve({ trm: () => json({}, 502), resumen });
    await fetchAll();
    expect(resumenCall()).toMatch(/\/api\/resumen$/);
  });

  it('after a save it reuses the real rate it already has', async () => {
    serve({ resumen });
    S.trm = 3950;
    S.trmReal = true;
    await fetchAll({ trm: false });
    expect(resumenCall()).toMatch(/\?trm=3950$/);
  });

  it('an error from /api/resumen is returned without throwing', async () => {
    stubNetwork(url => (url.includes('/api/resumen') ? json({ detail: 'Resumen: TRM inválida' }, 422) : json(url.includes('hero') ? HERO : { historial: [], movimientos: [], participantes_config: [] })));
    expect((await fetchAll({ trm: false })).error).toBe('Resumen: TRM inválida');
  });
});

describe('fetchAll after a failed load', () => {
  it('does not ask again for the figures when the rate settles later', async () => {
    stubNetwork(url => {
      if (url.includes('/api/trm')) return trmBody(4100);
      if (url.includes('/api/all')) return json({ detail: 'Error' }, 500);
      return json(url.includes('hero') ? HERO : url.includes('/api/participantes') ? [] : EMPTY_SUMMARY);
    });
    const { error, trm } = await fetchAll();
    await trm;
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(error).toBeTruthy();
    expect(calls.filter(url => url.includes('/api/resumen'))).toHaveLength(1);
  });
});

describe('request timeouts', () => {
  it('every kind of request carries a signal so a hung backend cannot freeze the app', async () => {
    serve();
    await postMovimiento({}, 'k');
    await fetchFundPreview({ valor_total: 1 });
    await fetchMovementPreview({});
    await postImportXlsx(new File(['x'], 'a.xlsx'), 'k');
    expect(inits).toHaveLength(4);
    expect(inits.every(init => init.signal instanceof AbortSignal)).toBe(true);
  });

  it('gives ordinary requests 15 s and the import 120 s', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    serve();
    await postMovimiento({}, 'k');
    await fetchFundPreview({ valor_total: 1 });
    await postImportXlsx(new File(['x'], 'a.xlsx'), 'k');
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([15000, 15000, 120000]);
    timeout.mockRestore();
  });

  it('a request that times out says the server was slow', async () => {
    stubNetwork(() => { throw new DOMException('signal timed out', 'TimeoutError'); });
    expect((await fetchAll({ trm: false })).error).toBe('El servidor tardó demasiado en responder; intenta de nuevo.');
  });
});
