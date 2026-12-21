import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_FUND, EMPTY_META, EMPTY_SUMMARY, S } from '../state/state';
import { calls, FONDO, inits, json, serve, stubNetwork, TRM_URL, trmBody, type Init } from '../test/network-stub';
import { adminHeader, exportUrl, fetchAll, fetchConversionPreview, fetchTRM, parseResponse, postFondo, postImportXlsx, postMovimiento, postParticipante, verifyAdmin } from './backend';

let store: Map<string, string>;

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

describe('fetchTRM', () => {
  it('stores the rate from the backend as real and caches it', async () => {
    serve({ trm: trmBody(4123.45) });
    expect(await fetchTRM()).toEqual({ cached: false, real: true });
    expect(S.trm).toBe(4123.45);
    expect(S.trmReal).toBe(true);
    expect(JSON.parse(store.get('fondi:last-trm') ?? '')).toMatchObject({ trm: 4123.45, at: expect.any(Number) });
  });

  it('an expired rate from the backend stays real but is flagged as cached', async () => {
    serve({ trm: trmBody(4000, false) });
    expect(await fetchTRM()).toEqual({ cached: true, real: true });
  });

  it('an expired rate from the backend is not cached: the week clock must not restart', async () => {
    serve({ trm: trmBody(4000, false) });
    await fetchTRM();
    expect(store.has('fondi:last-trm')).toBe(false);
  });

  it.each([
    ['502', () => json({ detail: 'No se pudo obtener la TRM' }, 502)],
    ['timeout', () => { throw new DOMException('timeout', 'TimeoutError'); }],
  ])('%s with a cache: uses the cache and stays real', async (_, handler) => {
    store.set('fondi:last-trm', JSON.stringify({ trm: 3999, at: Date.now() }));
    stubNetwork(handler);
    expect(await fetchTRM()).toEqual({ cached: true, real: true });
    expect(S.trm).toBe(3999);
    expect(S.trmReal).toBe(true);
  });

  it.each([
    ['older than a week', JSON.stringify({ trm: 3999, at: Date.now() - 8 * 24 * 3600 * 1000 })],
    ['saved before it carried a date', '3999'],
    ['corrupt', '{no'],
  ])('a cached rate %s is not used as today\'s: falls back to 4000, not real', async (_, saved) => {
    store.set('fondi:last-trm', saved);
    stubNetwork(() => json({}, 502));
    expect(await fetchTRM()).toEqual({ cached: true, real: false });
    expect(S.trm).toBe(4000);
    expect(S.trmReal).toBe(false);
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
    expect(result.error).toBeNull();
    expect(await result.trm).toBeNull();
  });

  it('by default asks for the rate and stores meta, notices and the fund block', async () => {
    serve({ all: { meta, avisos } });
    const result = await fetchAll();
    expect(calls.some(url => url.includes(TRM_URL))).toBe(true);
    expect((await result.trm)?.real).toBe(true);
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

  it('keeps the backend clock to prefill custom dates', async () => {
    serve();
    await fetchAll({ trm: false });
    expect(S.ahora).toBe('2026-06-10T09:30');
  });
});

describe('fetchAll with errors', () => {
  it('a 500 from /api/all returns the error and the rate carries on', async () => {
    stubNetwork(url => (url.includes(TRM_URL) ? trmBody(4100) : json({}, 500)));
    const result = await fetchAll();
    expect(result.error).toBe('El servidor respondió con error 500');
    expect((await result.trm)?.real).toBe(true);
    expect(S.trm).toBe(4100);
  });

  it('a network failure returns its message', async () => {
    stubNetwork(url => { if (url.includes(TRM_URL)) return trmBody(); throw new TypeError('Failed to fetch'); });
    expect((await fetchAll({ trm: false })).error).toBe('No pude conectar con el servidor; revisa tu conexión.');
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

  it('a 200 that is not JSON (a login page from a proxy) says so in Spanish, not with the JSON.parse message', async () => {
    await expect(parseResponse(new Response('<html>login</html>', { status: 200 }))).rejects.toThrow('El servidor respondió algo que no entiendo; intenta de nuevo.');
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

describe('adminHeader', () => {
  it('leaves an ASCII key as it is and sends the UTF-8 bytes of any other, which a header can carry', () => {
    expect(adminHeader('s3cret')).toBe('s3cret');
    expect(adminHeader('ñ€')).toBe('Ã±â\u0082¬');
    expect([...adminHeader('ñ€')].every(char => char.charCodeAt(0) <= 0xff)).toBe(true);
  });
});
