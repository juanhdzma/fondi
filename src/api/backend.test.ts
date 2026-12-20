import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_META, EMPTY_FONDO, EMPTY_RESUMEN, S } from '../state/state';
import { exportUrl, fetchAll, fetchFundPreview, fetchMovementPreview, fetchTRM, parseResponse, postFondo, postImportXlsx, postMovimiento, postParticipante, verifyAdmin } from './backend';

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
  S.meta = { ...DEFAULT_META };
  S.avisos = [];
  S.resumen = EMPTY_RESUMEN;
  S.fondo = EMPTY_FONDO;
  S.hero = {};
});

afterEach(() => vi.unstubAllGlobals());

const trmBody = (trm = 4000, fresca = true) => json({ trm, fresca });
const HERO = { rangos: { '1M': { puntos: [], cambio_pct: null, cambio_cop_pct: null, cambio_trm_pct: null, spots: { usd: null, cop: null, trm: null } } } };
const FONDO = { ultima: { fecha: '2026-01-01', valor_total: 1, precio_cuota: 1, cuotas_circ: 1, trm: 4000 }, cuotas_circ: 1, precio_cuota: 1 };

type Reply = Response | Promise<Response>;

function serve({ all = {}, trm = trmBody(), resumen = EMPTY_RESUMEN, hero = HERO }: { all?: object; trm?: Reply | (() => Reply); resumen?: unknown; hero?: unknown } = {}) {
  stubNetwork(url => {
    if (url.includes(TRM_URL)) return typeof trm === 'function' ? trm() : trm;
    if (url.includes('/api/resumen')) return json(resumen);
    if (url.includes('/api/grafica/hero')) return json(hero);
    if (url.includes('/api/participantes')) return json([]);
    return json({ historial: [], movimientos: [], participantes_config: [], fondo: FONDO, ...all });
  });
}

describe('fetchTRM', () => {
  it('backend ok: valor real y se cachea', async () => {
    serve({ trm: trmBody(4123.45) });
    expect(await fetchTRM()).toEqual({ cached: false, real: true });
    expect(S.trm).toBe(4123.45);
    expect(S.trmReal).toBe(true);
    expect(store.get('fondi:last-trm')).toBe('4123.45');
  });

  it('una TRM vencida del backend sigue siendo real pero se marca como en caché', async () => {
    serve({ trm: trmBody(4000, false) });
    expect(await fetchTRM()).toEqual({ cached: true, real: true });
  });

  it.each([
    ['502', () => json({ detail: 'No se pudo obtener la TRM' }, 502)],
    ['valor inválido', () => json({ trm: 'abc', fresca: true })],
    ['valor en cero', () => json({ trm: 0, fresca: true })],
    ['timeout', () => { throw new DOMException('timeout', 'TimeoutError'); }],
  ])('%s con caché: usa la caché y sigue siendo real', async (_, handler) => {
    store.set('fondi:last-trm', '3999');
    stubNetwork(handler);
    expect(await fetchTRM()).toEqual({ cached: true, real: true });
    expect(S.trm).toBe(3999);
    expect(S.trmReal).toBe(true);
  });

  it('pide la TRM al backend con un timeout mayor que el del backend', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    serve();
    await fetchTRM();
    expect(timeout).toHaveBeenCalledWith(6000);
    expect(calls[0]).toMatch(/\/api\/trm$/);
    expect(inits[0].signal).toBeInstanceOf(AbortSignal);
    timeout.mockRestore();
  });

  it('sin caché: fallback 4000, no real y no se persiste', async () => {
    stubNetwork(() => json({}, 502));
    expect(await fetchTRM()).toEqual({ cached: true, real: false });
    expect(S.trm).toBe(4000);
    expect(S.trmReal).toBe(false);
    expect(store.has('fondi:last-trm')).toBe(false);
  });

  it('nunca llama a datos.gov.co desde el navegador', async () => {
    serve();
    await fetchTRM();
    expect(calls.some(url => url.includes('datos.gov.co'))).toBe(false);
  });
});

describe('fetchAll', () => {
  const meta = { ...DEFAULT_META, tolerancia_cuotas: 0.5 };
  const avisos = [{ codigo: 'cuotas_inconsistentes', mensaje: 'x' }];

  it('trm:false no pide la TRM', async () => {
    serve({ all: { meta, avisos } });
    const result = await fetchAll({ trm: false });
    expect(calls.some(url => url.includes(TRM_URL))).toBe(false);
    expect(result).toEqual({ error: null, trm: null });
  });

  it('por defecto pide la TRM y guarda meta, avisos y el bloque del fondo', async () => {
    serve({ all: { meta, avisos } });
    const result = await fetchAll();
    expect(calls.some(url => url.includes(TRM_URL))).toBe(true);
    expect(result.trm?.real).toBe(true);
    expect(S.meta.tolerancia_cuotas).toBe(0.5);
    expect(S.avisos).toHaveLength(1);
    expect(S.fondo).toEqual(FONDO);
  });

  it('no espera a la TRM para pedir y guardar los datos del fondo', async () => {
    serve({ trm: () => new Promise(() => {}) });
    void fetchAll();
    await vi.waitFor(() => expect(calls.some(url => url.endsWith('/api/all'))).toBe(true));
    expect(calls.some(url => url.includes(TRM_URL))).toBe(true);
  });

  it('un meta parcial se mezcla con los defaults', async () => {
    serve({ all: { meta: { tolerancia_cuotas: 0.5 } } });
    await fetchAll({ trm: false });
    expect(S.meta).toEqual({ ...DEFAULT_META, tolerancia_cuotas: 0.5 });
  });

  it('un backend viejo sin meta deja los defaults', async () => {
    serve({ all: { meta: undefined, avisos: undefined, fondo: undefined } });
    await fetchAll({ trm: false });
    expect(S.meta).toEqual(DEFAULT_META);
    expect(S.avisos).toEqual([]);
    expect(S.fondo).toEqual(EMPTY_FONDO);
  });
});

describe('fetchAll y el resumen', () => {
  const resumen = { ...EMPTY_RESUMEN, tiene_valuacion: true, valor_total: 1234 };
  const resumenCall = () => calls.find(url => url.includes('/api/resumen'));

  it('guarda el resumen que calcula el backend', async () => {
    serve({ resumen });
    await fetchAll({ trm: false });
    expect(S.resumen).toEqual(resumen);
  });

  it('manda la TRM real que acaba de traer', async () => {
    serve({ trm: trmBody(4100), resumen });
    await fetchAll();
    expect(resumenCall()).toMatch(/\/api\/resumen\?trm=4100$/);
  });

  it('no manda la TRM de emergencia: el backend usa la de la última valuación', async () => {
    serve({ trm: () => json({}, 502), resumen });
    await fetchAll();
    expect(resumenCall()).toMatch(/\/api\/resumen$/);
  });

  it('tras guardar reutiliza la TRM real que ya tiene, sin volver a pedirla', async () => {
    serve({ resumen });
    S.trm = 3950;
    S.trmReal = true;
    await fetchAll({ trm: false });
    expect(resumenCall()).toMatch(/\?trm=3950$/);
  });

  it('un error de /api/resumen se devuelve sin lanzar', async () => {
    stubNetwork(url => (url.includes('/api/resumen') ? json({ detail: 'Resumen: TRM inválida' }, 422) : json(url.includes('hero') ? HERO : { historial: [], movimientos: [], participantes_config: [] })));
    expect((await fetchAll({ trm: false })).error).toBe('Resumen: TRM inválida');
  });
});

describe('fetchAll con errores', () => {
  it('un 500 de /api/all devuelve el error sin lanzar y la TRM sigue su curso', async () => {
    stubNetwork(url => (url.includes(TRM_URL) ? trmBody(4100) : json({}, 500)));
    const result = await fetchAll();
    expect(result.error).toBe('El servidor respondió con error 500');
    expect(result.trm?.real).toBe(true);
    expect(S.trm).toBe(4100);
  });

  it('un fallo de red devuelve su mensaje', async () => {
    stubNetwork(url => { if (url.includes(TRM_URL)) return trmBody(); throw new TypeError('Failed to fetch'); });
    expect((await fetchAll({ trm: false })).error).toBe('Failed to fetch');
  });
});

describe('postJSON', () => {
  it.each([
    ['postFondo', () => postFondo({}, 'k')],
    ['verifyAdmin', () => verifyAdmin('k')],
  ])('%s con 422 lanza el detail exacto del backend', async (_, call) => {
    stubNetwork(() => json({ detail: 'Valor total: debe ser mayor que 0' }, 422));
    await expect(call()).rejects.toThrow(/^Valor total: debe ser mayor que 0$/);
  });

  it('manda la clave en X-Admin-Key y el cuerpo como JSON', async () => {
    stubNetwork(() => json({ ok: true }, 201));
    await postFondo({ valor_total: 5 }, 'secreta');
    const [, init] = vi.mocked(fetch).mock.calls[0] as [string, Init];
    expect(init.headers['X-Admin-Key']).toBe('secreta');
    expect(JSON.parse(init.body)).toEqual({ valor_total: 5 });
  });
});

describe('rutas de escritura', () => {
  it.each([
    ['postMovimiento', '/api/movimiento', () => postMovimiento({ a: 1 }, 'clave')],
    ['postFondo', '/api/fondo', () => postFondo({ a: 1 }, 'clave')],
    ['postParticipante', '/api/participante', () => postParticipante({ a: 1 }, 'clave')],
    ['verifyAdmin', '/api/auth/verify', () => verifyAdmin('clave')],
  ])('%s hace POST a %s con la clave de administrador', async (_, path, call) => {
    stubNetwork(() => json({ ok: true }, 201));
    await call();
    expect(calls[0].endsWith(path)).toBe(true);
    expect(inits[0].method).toBe('POST');
    expect(inits[0].headers['X-Admin-Key']).toBe('clave');
    expect(inits[0].headers['Content-Type']).toBe('application/json');
  });

  it('postImportXlsx sube el archivo en el campo "file" con la clave', async () => {
    stubNetwork(() => json({ ok: true }));
    const file = new File(['x'], 'respaldo.xlsx');
    await postImportXlsx(file, 'clave');
    expect(calls[0].endsWith('/api/import')).toBe(true);
    expect(inits[0].method).toBe('POST');
    expect(inits[0].headers['X-Admin-Key']).toBe('clave');
    expect((inits[0].body as unknown as FormData).get('file')).toBe(file);
  });

  it('exportUrl apunta al endpoint de exportación', () => {
    expect(exportUrl().endsWith('/api/export')).toBe(true);
  });
});

describe('parseResponse', () => {
  it('devuelve el JSON cuando va bien', async () => {
    expect(await parseResponse(json({ ok: true, message: 'listo' }))).toEqual({ ok: true, message: 'listo' });
  });

  it('usa el detail del backend como mensaje', async () => {
    await expect(parseResponse(json({ detail: 'Monto: debe ser mayor que 0' }, 422))).rejects.toThrow('Monto: debe ser mayor que 0');
  });

  it.each([
    [401, 'clave de administrador'],
    [413, 'demasiado grande'],
    [429, 'Demasiados intentos'],
    [502, 'error 502'],
  ])('body que no es JSON con %s da un mensaje claro en español', async (status, expected) => {
    await expect(parseResponse(new Response('<html>', { status }))).rejects.toThrow(expected);
  });
});

describe('mutaciones', () => {
  it('postMovimiento devuelve la respuesta del backend', async () => {
    const body = { ok: true, message: 'Aporte de Ana por US$ 1.000,00 guardado', invalida: ['historial', 'movimientos'] };
    stubNetwork(() => json(body, 201));
    expect(await postMovimiento({}, 'k')).toEqual(body);
  });

  it('postImportXlsx lanza el detail del backend', async () => {
    stubNetwork(() => json({ detail: 'Hoja sin columnas' }, 400));
    await expect(postImportXlsx(new File(['x'], 'r.xlsx'), 'k')).rejects.toThrow('Hoja sin columnas');
  });
});
