import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_META, S } from '../state/state';
import { currentTrm, fetchAll, fetchMovementsView, fetchParticipantPanel } from './backend';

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
  S.meta = { ...EMPTY_META };
  S.participantes = [];
});

afterEach(() => vi.unstubAllGlobals());

describe('participants and views computed by the backend', () => {
  const participantes = [{ nombre: 'Ana', activo: true, oculto: false, elegible: true, cuotas: 10, valor_actual: 12, posicion: 0, retiro_total: null }];

  it('fetchAll stores the list from /api/participantes', async () => {
    stubNetwork(url => json(url.includes('/api/participantes') ? participantes : {}));
    await fetchAll({ trm: false });
    expect(S.participantes).toEqual(participantes);
  });

  it('fetchMovementsView sends the filters as typed and leaves out the blank ones', async () => {
    stubNetwork(() => json({ participantes: [], grupos: [] }));
    await fetchMovementsView({ person: '', type: 'all', query: '  ', period: 'todo' });
    expect(calls[0]).toMatch(/\/api\/movimientos\/vista\?tipo=all&periodo=todo$/);

    await fetchMovementsView({ person: 'Ana María', type: 'retiro', query: ' 1.500 ', period: '3m' });
    const url = new URL(calls[1], 'http://x');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ persona: 'Ana María', tipo: 'retiro', q: '1.500', periodo: '3m' });
  });

  it('fetchParticipantPanel encodes the name and only sends a real rate', async () => {
    stubNetwork(() => json({ nombre: 'Ana/Ñu' }));
    await fetchParticipantPanel('Ana/Ñu');
    expect(calls[0]).toMatch(/\/api\/participantes\/Ana%2F%C3%91u$/);

    S.trm = 3950;
    S.trmReal = true;
    await fetchParticipantPanel('Ana');
    expect(calls[1]).toMatch(/\/api\/participantes\/Ana\?trm=3950$/);
  });

  it('passes the signal so a stale query can be cancelled', async () => {
    stubNetwork(() => json({}));
    const controller = new AbortController();
    await fetchParticipantPanel('Ana', controller.signal);
    expect(inits[0].signal?.aborted).toBe(false);
    controller.abort();
    expect(inits[0].signal?.aborted).toBe(true);
  });

  it('a view error arrives as an Error with the backend text', async () => {
    stubNetwork(() => json({ detail: 'debe ser uno de estos valores: aporte, retiro' }, 400));
    await expect(fetchMovementsView({ person: '', type: 'x', query: '', period: 'todo' })).rejects.toThrow('debe ser uno de estos valores');
  });
});

describe('currentTrm', () => {
  it('is the rate only when it is real, never the emergency value', () => {
    S.trm = 4000;
    S.trmReal = false;
    expect(currentTrm()).toBeNull();
    S.trmReal = true;
    expect(currentTrm()).toBe(4000);
  });
});
