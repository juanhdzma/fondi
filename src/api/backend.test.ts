import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_FUND, EMPTY_META, EMPTY_SUMMARY, S } from '../state/state';
import { exportUrl, fetchAll, fetchConversionPreview, fetchFundPreview, fetchMovementPreview, fetchTRM, parseResponse, postFondo, postImportXlsx, postMovimiento, postParticipante, verifyAdmin } from './backend';

const TRM_URL = '/api/trm';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let store: Map<string, string>;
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

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
  S.trm = null;
  S.trmReal = false;
  S.meta = { ...EMPTY_META };
  S.avisos = [];
  S.resumen = EMPTY_SUMMARY;
  S.fondo = EMPTY_FUND;
  S.hero = {};
});

afterEach(() => vi.unstubAllGlobals());

const trmBody = (trm = 4000, fresca = true) => json({ trm, fresca });
const HERO = { rangos: { '1M': { puntos: [], cambio_pct: null, cambio_cop_pct: null, cambio_trm_pct: null, spots: { usd: null, cop: null, trm: null } } } };
const FONDO = { ultima: { fecha: '2026-01-01', valor_total: 1 }, frescura: { texto: 'Actualizado hoy', obsoleta: false } };

type Reply = Response | Promise<Response>;

function serve({ all = {}, trm = trmBody(), resumen = EMPTY_SUMMARY, hero = HERO }: { all?: object; trm?: Reply | (() => Reply); resumen?: unknown; hero?: unknown } = {}) {
  stubNetwork(url => {
    if (url.includes(TRM_URL)) return typeof trm === 'function' ? trm() : trm;
    if (url.includes('/api/resumen')) return json(resumen);
    if (url.includes('/api/grafica/hero')) return json(hero);
    if (url.includes('/api/participantes')) return json([]);
    return json({ fondo: FONDO, ...all });
  });
}

describe('fetchTRM', () => {
  it('stores the rate from the backend as real and caches it', async () => {
    serve({ trm: trmBody(4123.45) });
    expect(await fetchTRM()).toEqual({ cached: false, real: true });
    expect(S.trm).toBe(4123.45);
    expect(S.trmReal).toBe(true);
    expect(store.get('fondi:last-trm')).toBe('4123.45');
  });

  it('an expired rate from the backend stays real but is flagged as cached', async () => {
    serve({ trm: trmBody(4000, false) });
    expect(await fetchTRM()).toEqual({ cached: true, real: true });
  });

  it.each([
    ['502', () => json({ detail: 'No se pudo obtener la TRM' }, 502)],
    ['invalid value', () => json({ trm: 'abc', fresca: true })],
    ['zero value', () => json({ trm: 0, fresca: true })],
    ['timeout', () => { throw new DOMException('timeout', 'TimeoutError'); }],
  ])('%s with a cache: uses the cache and stays real', async (_, handler) => {
    store.set('fondi:last-trm', '3999');
    stubNetwork(handler);
    expect(await fetchTRM()).toEqual({ cached: true, real: true });
    expect(S.trm).toBe(3999);
    expect(S.trmReal).toBe(true);
  });

  it('asks the backend for the rate with a timeout longer than the backend one', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    serve();
    await fetchTRM();
    expect(timeout).toHaveBeenCalledWith(6000);
    expect(calls[0]).toMatch(/\/api\/trm$/);
    expect(inits[0].signal).toBeInstanceOf(AbortSignal);
    timeout.mockRestore();
  });

  it('without a cache: falls back to 4000, not real and not persisted', async () => {
    stubNetwork(() => json({}, 502));
    expect(await fetchTRM()).toEqual({ cached: true, real: false });
    expect(S.trm).toBe(4000);
    expect(S.trmReal).toBe(false);
    expect(store.has('fondi:last-trm')).toBe(false);
  });

  it('never calls datos.gov.co from the browser', async () => {
    serve();
    await fetchTRM();
    expect(calls.some(url => url.includes('datos.gov.co'))).toBe(false);
  });
});

describe('fetchAll', () => {
  const meta = { ...EMPTY_META, auth_aviso: 'Tras 10 intentos fallidos...' };
  const avisos = [{ codigo: 'cuotas_inconsistentes', mensaje: 'x' }];

  it('trm:false does not ask for the rate', async () => {
    serve({ all: { meta, avisos } });
    const result = await fetchAll({ trm: false });
    expect(calls.some(url => url.includes(TRM_URL))).toBe(false);
    expect(result).toEqual({ error: null, trm: null });
  });

  it('by default asks for the rate and stores meta, notices and the fund block', async () => {
    serve({ all: { meta, avisos } });
    const result = await fetchAll();
    expect(calls.some(url => url.includes(TRM_URL))).toBe(true);
    expect(result.trm?.real).toBe(true);
    expect(S.meta.auth_aviso).toBe('Tras 10 intentos fallidos...');
    expect(S.avisos).toHaveLength(1);
    expect(S.fondo).toEqual(FONDO);
  });

  it('requests the fund data and the rate in parallel', async () => {
    serve({ trm: () => new Promise(() => {}) });
    void fetchAll();
    await vi.waitFor(() => expect(calls.some(url => url.endsWith('/api/all'))).toBe(true));
    expect(calls.some(url => url.includes(TRM_URL))).toBe(true);
  });

  it('a partial meta is merged with the empty one', async () => {
    serve({ all: { meta: { auth_aviso: 'x' } } });
    await fetchAll({ trm: false });
    expect(S.meta).toEqual({ ...EMPTY_META, auth_aviso: 'x' });
  });

  it('an answer without meta keeps the empty defaults', async () => {
    serve({ all: { meta: undefined, avisos: undefined, fondo: undefined } });
    await fetchAll({ trm: false });
    expect(S.meta).toEqual(EMPTY_META);
    expect(S.avisos).toEqual([]);
    expect(S.fondo).toEqual(EMPTY_FUND);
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

  it('sends the real rate it just fetched', async () => {
    serve({ trm: trmBody(4100), resumen });
    await fetchAll();
    expect(resumenCall()).toMatch(/\/api\/resumen\?trm=4100$/);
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

describe('fetchAll with errors', () => {
  it('a 500 from /api/all returns the error and the rate carries on', async () => {
    stubNetwork(url => (url.includes(TRM_URL) ? trmBody(4100) : json({}, 500)));
    const result = await fetchAll();
    expect(result.error).toBe('El servidor respondió con error 500');
    expect(result.trm?.real).toBe(true);
    expect(S.trm).toBe(4100);
  });

  it('a network failure returns its message', async () => {
    stubNetwork(url => { if (url.includes(TRM_URL)) return trmBody(); throw new TypeError('Failed to fetch'); });
    expect((await fetchAll({ trm: false })).error).toBe('Failed to fetch');
  });
});

describe('postJSON', () => {
  it.each([
    ['postFondo', () => postFondo({}, 'k')],
    ['verifyAdmin', () => verifyAdmin('k')],
  ])('%s with a 422 throws the exact backend detail', async (_, call) => {
    stubNetwork(() => json({ detail: 'Valor total: debe ser mayor que 0' }, 422));
    await expect(call()).rejects.toThrow(/^Valor total: debe ser mayor que 0$/);
  });

  it('sends the key in X-Admin-Key and the body as JSON', async () => {
    stubNetwork(() => json({ ok: true }, 201));
    await postFondo({ valor_total: 5 }, 'secreta');
    const [, init] = vi.mocked(fetch).mock.calls[0] as [string, Init];
    expect(init.headers['X-Admin-Key']).toBe('secreta');
    expect(JSON.parse(init.body)).toEqual({ valor_total: 5 });
  });
});

describe('write routes', () => {
  it.each([
    ['postMovimiento', '/api/movimiento', () => postMovimiento({ a: 1 }, 'clave')],
    ['postFondo', '/api/fondo', () => postFondo({ a: 1 }, 'clave')],
    ['postParticipante', '/api/participante', () => postParticipante({ a: 1 }, 'clave')],
    ['verifyAdmin', '/api/auth/verify', () => verifyAdmin('clave')],
  ])('%s POSTs to %s with the admin key', async (_, path, call) => {
    stubNetwork(() => json({ ok: true }, 201));
    await call();
    expect(calls[0].endsWith(path)).toBe(true);
    expect(inits[0].method).toBe('POST');
    expect(inits[0].headers['X-Admin-Key']).toBe('clave');
    expect(inits[0].headers['Content-Type']).toBe('application/json');
  });

  it('postImportXlsx uploads the file in the "file" field with the key', async () => {
    stubNetwork(() => json({ ok: true }));
    const file = new File(['x'], 'respaldo.xlsx');
    await postImportXlsx(file, 'clave');
    expect(calls[0].endsWith('/api/import')).toBe(true);
    expect(inits[0].method).toBe('POST');
    expect(inits[0].headers['X-Admin-Key']).toBe('clave');
    expect((inits[0].body as unknown as FormData).get('file')).toBe(file);
  });

  it('exportUrl points at the export endpoint', () => {
    expect(exportUrl().endsWith('/api/export')).toBe(true);
  });
});

describe('parseResponse', () => {
  it('returns the JSON when it goes well', async () => {
    expect(await parseResponse(json({ ok: true, message: 'listo' }))).toEqual({ ok: true, message: 'listo' });
  });

  it('uses the backend detail as the message', async () => {
    await expect(parseResponse(json({ detail: 'Monto: debe ser mayor que 0' }, 422))).rejects.toThrow('Monto: debe ser mayor que 0');
  });

  it.each([401, 413, 429])('the backend detail wins over any generic text for a %i', async status => {
    await expect(parseResponse(json({ detail: 'Demasiados intentos fallidos' }, status))).rejects.toThrow('Demasiados intentos fallidos');
  });

  it.each([401, 413, 429, 502])('a non-JSON body with %i gets the generic message', async status => {
    await expect(parseResponse(new Response('<html>', { status }))).rejects.toThrow(`El servidor respondió con error ${status}`);
  });
});

describe('mutations', () => {
  it('postMovimiento returns the backend answer', async () => {
    const body = { ok: true, message: 'Aporte de Ana por US$ 1.000,00 guardado' };
    stubNetwork(() => json(body, 201));
    expect(await postMovimiento({}, 'k')).toEqual(body);
  });

  it('postImportXlsx throws the backend detail', async () => {
    stubNetwork(() => json({ detail: 'Hoja sin columnas' }, 400));
    await expect(postImportXlsx(new File(['x'], 'r.xlsx'), 'k')).rejects.toThrow('Hoja sin columnas');
  });
});

describe('previews and the real rate', () => {
  it('fetchConversionPreview POSTs the typed figure without the admin key', async () => {
    stubNetwork(() => json({ monto_cop: 400000, trm_aplicada: 4000, aviso: null }));
    expect(await fetchConversionPreview({ monto: 100, monto_cop: 400000 })).toMatchObject({ trm_aplicada: 4000 });
    expect(calls[0]).toMatch(/\/api\/movimiento\/conversion$/);
    expect(JSON.parse(inits[0].body)).toEqual({ monto: 100, monto_cop: 400000 });
    expect(inits[0].headers).not.toHaveProperty('X-Admin-Key');
  });

  it('keeps the participants summary the backend sends', async () => {
    serve({ all: { participantes_resumen: '2 activos · 1 oculto' } });
    await fetchAll({ trm: false });
    expect(S.participantesResumen).toBe('2 activos · 1 oculto');
  });
});
