import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_META, EMPTY_FONDO, EMPTY_RESUMEN, S } from '../state/state';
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
    if (url.includes('/api/resumen')) return json(EMPTY_RESUMEN);
    if (url.includes('/api/grafica/hero')) return json(HERO);
    if (url.includes('/api/participantes')) return json([]);
    return json({ historial: [], movimientos: [], participantes_config: [], ...all });
  });
}

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  S.trm = null;
  S.trmReal = false;
  S.meta = { ...DEFAULT_META };
  S.fondo = EMPTY_FONDO;
  S.hero = {};
});

afterEach(() => vi.unstubAllGlobals());

describe('fetchAll y la serie del gráfico', () => {
  const heroCall = () => calls.find(url => url.includes('/api/grafica/hero'));

  it('guarda las series por rango que resuelve el backend', async () => {
    serve();
    await fetchAll({ trm: false });
    expect(S.hero).toEqual(HERO.rangos);
  });

  it('manda hoy en hora local y la TRM real', async () => {
    serve({ trm: trmBody(4100) });
    await fetchAll();
    expect(heroCall()).toMatch(/\/api\/grafica\/hero\?trm=4100&hoy=\d{4}-\d{2}-\d{2}$/);
  });

  it('sin TRM real solo manda hoy', async () => {
    serve();
    await fetchAll({ trm: false });
    expect(heroCall()).toMatch(/\/api\/grafica\/hero\?hoy=\d{4}-\d{2}-\d{2}$/);
  });

  it('ya no ordena ni deduplica el historial: lo recibe resuelto', async () => {
    serve({ all: { historial: [{ fecha: '2026-03-01' }, { fecha: '2026-01-01' }] } });
    await fetchAll({ trm: false });
    expect(S).not.toHaveProperty('historial');
  });
});

describe('previews', () => {
  it('fetchMovementPreview hace POST público con el cuerpo en JSON', async () => {
    stubNetwork(() => json({ cuotas: 5 }));
    const signal = new AbortController().signal;
    expect(await fetchMovementPreview({ persona: 'Ana', monto: 5 }, signal)).toEqual({ cuotas: 5 });
    expect(calls[0]).toMatch(/\/api\/movimiento\/preview$/);
    expect(inits[0].method).toBe('POST');
    expect(JSON.parse(inits[0].body)).toEqual({ persona: 'Ana', monto: 5 });
    expect(inits[0].headers).not.toHaveProperty('X-Admin-Key');
    expect(inits[0].signal).toBe(signal);
  });

  it('el detail de un 400 del preview llega como mensaje', async () => {
    stubNetwork(() => json({ detail: 'Ana tiene 5.0000 cuotas y el retiro pide 10.0000' }, 400));
    await expect(fetchMovementPreview({}, undefined)).rejects.toThrow('Ana tiene 5.0000 cuotas y el retiro pide 10.0000');
  });

  it('fetchFundPreview pide el valor por query string', async () => {
    stubNetwork(() => json({ precio_cuota: 1.1 }));
    await fetchFundPreview({ valor_total: 1100.5 }, undefined);
    expect(calls[0]).toMatch(/\/api\/fondo\/preview\?valor_total=1100.5$/);
  });
});

