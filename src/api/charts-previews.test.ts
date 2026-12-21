import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_FUND, EMPTY_META, EMPTY_SUMMARY, S } from '../state/state';
import { fetchAll, fetchFundPreview, fetchMovementPreview } from './backend';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const trmBody = (trm = 4000, fresca = true) => json({ trm, fresca });
const HERO = { rangos: { '1M': { puntos: [], cambio_pct: null, cambio_cop_pct: null, cambio_trm_pct: null, spots: { usd: null, cop: null, trm: null } } } };

type Init = RequestInit & { headers: Record<string, string>; body: string };

let calls: string[];
let inits: Init[];

function stubNetwork(handler: (url: string, init?: Init) => Response | Promise<Response>) {
  calls = [];
  inits = [];
  vi.stubGlobal('fetch', vi.fn(async (url: unknown, init?: RequestInit) => {
    calls.push(String(url));
    inits.push(init as Init);
    return handler(String(url), init as Init);
  }));
}

function serve({ all = {}, trm = trmBody() } = {}) {
  stubNetwork(url => {
    if (url.includes('/api/trm')) return trm;
    if (url.includes('/api/resumen')) return json(EMPTY_SUMMARY);
    if (url.includes('/api/grafica/hero')) return json(HERO);
    if (url.includes('/api/participantes')) return json([]);
    return json({ historial: [], movimientos: [], participantes_config: [], ...all });
  });
}

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  S.trm = null;
  S.trmReal = false;
  S.meta = { ...EMPTY_META };
  S.fondo = EMPTY_FUND;
  S.hero = {};
});

afterEach(() => vi.unstubAllGlobals());

describe('fetchAll and the chart series', () => {
  const heroCall = () => calls.find(url => url.includes('/api/grafica/hero'));

  it('stores the per-range series the backend resolves', async () => {
    serve();
    await fetchAll({ trm: false });
    expect(S.hero).toEqual(HERO.rangos);
  });

  it('sends the real rate and no client date', async () => {
    serve({ trm: trmBody(4100) });
    const result = await fetchAll();
    await result.trm;
    await vi.waitFor(() => expect(calls.filter(url => url.includes('/api/grafica/hero')).at(-1)).toMatch(/\/api\/grafica\/hero\?trm=4100$/));
  });

  it('without a real rate sends nothing', async () => {
    serve();
    await fetchAll({ trm: false });
    expect(heroCall()).toMatch(/\/api\/grafica\/hero$/);
  });

  it('no longer sorts or dedupes the history: it receives it resolved', async () => {
    serve({ all: { historial: [{ fecha: '2026-03-01' }, { fecha: '2026-01-01' }] } });
    await fetchAll({ trm: false });
    expect(S).not.toHaveProperty('historial');
  });
});

describe('previews', () => {
  it('fetchMovementPreview POSTs the body as JSON without the admin key', async () => {
    stubNetwork(() => json({ cuotas: 5 }));
    const controller = new AbortController();
    const signal = controller.signal;
    expect(await fetchMovementPreview({ persona: 'Ana', monto: 5 }, signal)).toEqual({ cuotas: 5 });
    expect(calls[0]).toMatch(/\/api\/movimiento\/preview$/);
    expect(inits[0].method).toBe('POST');
    expect(JSON.parse(inits[0].body)).toEqual({ persona: 'Ana', monto: 5 });
    expect(inits[0].headers).not.toHaveProperty('X-Admin-Key');
    expect(inits[0].signal?.aborted).toBe(false);
    controller.abort();
    expect(inits[0].signal?.aborted).toBe(true);
  });

  it('the detail of a preview 400 arrives as the message', async () => {
    stubNetwork(() => json({ detail: 'Ana tiene 5.0000 cuotas y el retiro pide 10.0000' }, 400));
    await expect(fetchMovementPreview({}, undefined)).rejects.toThrow('Ana tiene 5.0000 cuotas y el retiro pide 10.0000');
  });

  it('fetchFundPreview sends the value in the query string', async () => {
    stubNetwork(() => json({ precio_cuota: 1.1 }));
    await fetchFundPreview({ valor_total: 1100.5 }, undefined);
    expect(calls[0]).toMatch(/\/api\/fondo\/preview\?valor_total=1100.5$/);
  });
});

