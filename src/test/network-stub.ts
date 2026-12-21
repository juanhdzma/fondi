import { vi } from 'vitest';
import { EMPTY_META, EMPTY_SUMMARY } from '../state/state';

export const TRM_URL = '/api/trm';
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

export type Init = RequestInit & { headers: Record<string, string>; body: string };
export type Reply = Response | Promise<Response>;

export let calls: string[] = [];
export let inits: Init[] = [];

export function stubNetwork(handler: (url: string, init?: Init) => Response | Promise<Response>) {
  calls = [];
  inits = [];
  vi.stubGlobal('fetch', vi.fn(async (url: unknown, init?: RequestInit) => {
    calls.push(String(url));
    inits.push(init as Init);
    return handler(String(url), init as Init);
  }));
}

export const trmBody = (trm = 4000, fresca = true) => json({ trm, fresca });
export const HERO = { rangos: { '1M': { puntos: [], cambio_pct: null, cambio_cop_pct: null, cambio_trm_pct: null, spots: { usd: null, cop: null, trm: null } } } };
export const FONDO = { ultima: { valor_total: 1 }, fecha_minima: '2026-06-01T10:00', frescura: { texto: 'Actualizado hoy', obsoleta: false } };

export function serve({ all = {}, trm = trmBody(), resumen = EMPTY_SUMMARY, hero = HERO }: { all?: object; trm?: Reply | (() => Reply); resumen?: unknown; hero?: unknown } = {}) {
  stubNetwork(url => {
    if (url.includes(TRM_URL)) return typeof trm === 'function' ? trm() : trm;
    if (url.includes('/api/resumen')) return json(resumen);
    if (url.includes('/api/grafica/hero')) return json(hero);
    if (url.includes('/api/participantes')) return json([]);
    return json({ ahora: '2026-06-10T09:30', fondo: FONDO, meta: EMPTY_META, avisos: [], participantes_resumen: '', ...all });
  });
}
