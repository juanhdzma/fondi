import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_META, EMPTY_RESUMEN, S } from '../state/state.js';
import { exportUrl, fetchAll, fetchTRM, parseResponse, postFondo, postImportXlsx, postMovimiento, postParticipante, verifyAdmin } from './backend.js';

const TRM_URL = 'datos.gov.co';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

let store;
let calls;
let inits;

function stubNetwork(handler) {
  calls = [];
  inits = [];
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    calls.push(String(url));
    inits.push(init);
    return handler(String(url), init);
  }));
}

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  });
  S.trm = null;
  S.trmReal = false;
  S.meta = { ...DEFAULT_META };
  S.avisos = [];
  S.resumen = EMPTY_RESUMEN;
});

afterEach(() => vi.unstubAllGlobals());

describe('fetchTRM', () => {
  it('datos.gov.co ok: valor real y se cachea', async () => {
    stubNetwork(() => json([{ valor: '4123.45' }]));
    expect(await fetchTRM()).toEqual({ cached: false, real: true });
    expect(S.trm).toBe(4123.45);
    expect(S.trmReal).toBe(true);
    expect(store.get('fondi:last-trm')).toBe('4123.45');
  });

  it.each([
    ['500', () => json({}, 500)],
    ['valor inválido', () => json([{ valor: 'abc' }])],
    ['valor en cero', () => json([{ valor: '0' }])],
    ['timeout', () => { throw new DOMException('timeout', 'TimeoutError'); }],
  ])('%s con caché: usa la caché y sigue siendo real', async (_, handler) => {
    store.set('fondi:last-trm', '3999');
    stubNetwork(handler);
    expect(await fetchTRM()).toEqual({ cached: true, real: true });
    expect(S.trm).toBe(3999);
    expect(S.trmReal).toBe(true);
  });

  it('pide la TRM con un timeout de 4 segundos', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    stubNetwork(() => json([{ valor: '4000' }]));
    await fetchTRM();
    expect(timeout).toHaveBeenCalledWith(4000);
    expect(inits[0].signal).toBeInstanceOf(AbortSignal);
    timeout.mockRestore();
  });

  it('sin caché: fallback 4000, no real y no se persiste', async () => {
    stubNetwork(() => json({}, 500));
    expect(await fetchTRM()).toEqual({ cached: true, real: false });
    expect(S.trm).toBe(4000);
    expect(S.trmReal).toBe(false);
    expect(store.has('fondi:last-trm')).toBe(false);
  });
});

describe('fetchAll', () => {
  const payload = {
    historial: [{ fecha: '2026-01-01', valor_total: 1 }],
    movimientos: [],
    participantes_config: [],
    meta: { ...DEFAULT_META, tolerancia_cuotas: 0.5 },
    avisos: [{ codigo: 'cuotas_inconsistentes', mensaje: 'x' }],
  };
  const handler = url => (url.includes(TRM_URL) ? json([{ valor: '4000' }]) : json(payload));

  it('trm:false no llama a datos.gov.co', async () => {
    stubNetwork(handler);
    const result = await fetchAll({ trm: false });
    expect(calls.some(url => url.includes(TRM_URL))).toBe(false);
    expect(result).toEqual({ error: null, trm: null });
  });

  it('por defecto pide la TRM y guarda meta y avisos', async () => {
    stubNetwork(handler);
    const result = await fetchAll();
    expect(calls.some(url => url.includes(TRM_URL))).toBe(true);
    expect(result.trm.real).toBe(true);
    expect(S.meta.tolerancia_cuotas).toBe(0.5);
    expect(S.avisos).toHaveLength(1);
  });

  it('no espera a la TRM para pedir y guardar los datos del fondo', async () => {
    stubNetwork(url => (url.includes(TRM_URL) ? new Promise(() => {}) : json(payload)));
    void fetchAll();
    await vi.waitFor(() => expect(S.historial).toHaveLength(1));
    expect(calls.some(url => url.endsWith('/api/all'))).toBe(true);
    expect(calls.some(url => url.includes(TRM_URL))).toBe(true);
  });

  it('un meta parcial se mezcla con los defaults', async () => {
    stubNetwork(() => json({ ...payload, meta: { tolerancia_cuotas: 0.5 } }));
    await fetchAll({ trm: false });
    expect(S.meta).toEqual({ ...DEFAULT_META, tolerancia_cuotas: 0.5 });
  });

  it('un backend viejo sin meta deja los defaults', async () => {
    stubNetwork(url => (url.includes(TRM_URL) ? json([{ valor: '4000' }]) : json({ ...payload, meta: undefined, avisos: undefined })));
    await fetchAll({ trm: false });
    expect(S.meta).toEqual(DEFAULT_META);
    expect(S.avisos).toEqual([]);
  });
});

describe('fetchAll y el resumen', () => {
  const resumen = { ...EMPTY_RESUMEN, tiene_valuacion: true, valor_total: 1234 };
  const serve = () => stubNetwork(url => {
    if (url.includes(TRM_URL)) return json([{ valor: '4100' }]);
    if (url.includes('/api/resumen')) return json(resumen);
    return json({ historial: [], movimientos: [], participantes_config: [] });
  });
  const resumenCall = () => calls.find(url => url.includes('/api/resumen'));

  it('guarda el resumen que calcula el backend', async () => {
    serve();
    await fetchAll({ trm: false });
    expect(S.resumen).toEqual(resumen);
  });

  it('manda la TRM real que acaba de traer', async () => {
    serve();
    await fetchAll();
    expect(resumenCall()).toMatch(/\/api\/resumen\?trm=4100$/);
  });

  it('no manda la TRM de emergencia: el backend usa la de la última valuación', async () => {
    stubNetwork(url => {
      if (url.includes(TRM_URL)) return json({}, 500);
      return json(url.includes('/api/resumen') ? resumen : { historial: [], movimientos: [], participantes_config: [] });
    });
    await fetchAll();
    expect(resumenCall()).toMatch(/\/api\/resumen$/);
  });

  it('tras guardar reutiliza la TRM real que ya tiene, sin volver a pedirla', async () => {
    serve();
    S.trm = 3950;
    S.trmReal = true;
    await fetchAll({ trm: false });
    expect(resumenCall()).toMatch(/\?trm=3950$/);
  });

  it('un error de /api/resumen se devuelve sin lanzar', async () => {
    stubNetwork(url => (url.includes('/api/resumen') ? json({ detail: 'Resumen: TRM inválida' }, 422) : json({ historial: [], movimientos: [], participantes_config: [] })));
    expect((await fetchAll({ trm: false })).error).toBe('Resumen: TRM inválida');
  });
});

describe('fetchAll ordena y deduplica el historial', () => {
  const snapshot = (fecha, valor_total) => ({ fecha, valor_total, precio_cuota: 1, cuotas_circ: valor_total, trm: 4000 });
  const serve = historial => stubNetwork(() => json({ historial, movimientos: [], participantes_config: [] }));

  it('ordena por fecha un historial que llegó desordenado', async () => {
    serve([snapshot('2026-03-01', 3), snapshot('2026-01-01', 1), snapshot('2026-02-01', 2)]);
    await fetchAll({ trm: false });
    expect(S.historial.map(h => h.fecha)).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
  });

  it('con dos valuaciones el mismo día se queda la más reciente', async () => {
    serve([snapshot('2026-02-01T18:00', 20), snapshot('2026-02-01T09:00', 10), snapshot('2026-01-01', 1)]);
    await fetchAll({ trm: false });
    expect(S.historial.map(h => [h.fecha, h.valor_total])).toEqual([['2026-01-01', 1], ['2026-02-01T18:00', 20]]);
  });

  it('un día solo con fecha y otro con hora no se mezclan', async () => {
    serve([snapshot('2026-02-02', 2), snapshot('2026-02-01T23:59', 1)]);
    await fetchAll({ trm: false });
    expect(S.historial).toHaveLength(2);
  });
});

describe('fetchAll con errores', () => {
  it('un 500 de /api/all devuelve el error sin lanzar y la TRM sigue su curso', async () => {
    stubNetwork(url => (url.includes(TRM_URL) ? json([{ valor: '4100' }]) : json({}, 500)));
    const result = await fetchAll();
    expect(result.error).toBe('El servidor respondió con error 500');
    expect(result.trm.real).toBe(true);
    expect(S.trm).toBe(4100);
  });

  it('un fallo de red devuelve su mensaje', async () => {
    stubNetwork(url => { if (url.includes(TRM_URL)) return json([{ valor: '4000' }]); throw new TypeError('Failed to fetch'); });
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
    const [, init] = fetch.mock.calls[0];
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
    expect(inits[0].body.get('file')).toBe(file);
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
    await expect(postImportXlsx(new Blob(['x']), 'k')).rejects.toThrow('Hoja sin columnas');
  });
});
