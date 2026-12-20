import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_META, S } from '../state/state';
import { fetchAll, fetchMovementsView, fetchParticipantPanel } from './backend';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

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
  S.trm = null;
  S.trmReal = false;
  S.meta = { ...DEFAULT_META };
  S.participantes = [];
});

afterEach(() => vi.unstubAllGlobals());

describe('participantes y vistas que calcula el backend', () => {
  const participantes = [{ nombre: 'Ana', activo: true, oculto: false, cuotas: 10, valor_actual: 12, posicion: 0 }];

  it('fetchAll guarda la lista de /api/participantes', async () => {
    stubNetwork(url => json(url.includes('/api/participantes') ? participantes : { historial: [], movimientos: [], participantes_config: [] }));
    await fetchAll({ trm: false });
    expect(S.participantes).toEqual(participantes);
  });

  it('fetchMovementsView solo manda los filtros que no son el valor por defecto, más la fecha local', async () => {
    stubNetwork(() => json({ participantes: [], grupos: [] }));
    await fetchMovementsView({ person: '', type: 'all', query: '  ', period: 'todo' });
    expect(calls[0]).toMatch(/\/api\/movimientos\/vista\?hoy=\d{4}-\d{2}-\d{2}$/);

    await fetchMovementsView({ person: 'Ana María', type: 'retiro', query: ' 1.500 ', period: '3m' });
    const url = new URL(calls[1], 'http://x');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ persona: 'Ana María', tipo: 'retiro', q: '1.500', periodo: '3m' });
  });

  it('fetchParticipantPanel codifica el nombre y solo manda la TRM real', async () => {
    stubNetwork(() => json({ nombre: 'Ana/Ñu' }));
    await fetchParticipantPanel('Ana/Ñu');
    expect(calls[0]).toMatch(/\/api\/participantes\/Ana%2F%C3%91u\?hoy=\d{4}-\d{2}-\d{2}$/);

    S.trm = 3950;
    S.trmReal = true;
    await fetchParticipantPanel('Ana');
    expect(calls[1]).toMatch(/\/api\/participantes\/Ana\?trm=3950&hoy=/);
  });

  it('pasa la señal para poder cancelar una consulta vieja', async () => {
    stubNetwork(() => json({}));
    const controller = new AbortController();
    await fetchParticipantPanel('Ana', controller.signal);
    expect(inits[0].signal).toBe(controller.signal);
  });

  it('un error de la vista llega como Error con el texto del backend', async () => {
    stubNetwork(() => json({ detail: 'debe ser uno de estos valores: aporte, retiro' }, 400));
    await expect(fetchMovementsView({ person: '', type: 'x', query: '', period: 'todo' })).rejects.toThrow('debe ser uno de estos valores');
  });
});
