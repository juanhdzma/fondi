import { API_BASE_URL } from '../state/config';
import { S } from '../state/state';
import { ImportOutcomeUnknownError, NetworkError, UnknownOutcomeError, errorMessage } from '../utils/error-message';
import type { ConversionPreview, Fund, TrmResponse, WriteResult, FundPreview, FundSummary, HeroRange, Meta, MovementPreview, MovementsView, Notice, Participant, ParticipantPanel } from '../state/state';

const REQUEST_TIMEOUT_MS = 15_000;
const IMPORT_TIMEOUT_MS = 120_000;
const UNREADABLE_RESPONSE = 'El servidor respondió algo que no entiendo; intenta de nuevo.';

const withTimeout = (ms: number, signal?: AbortSignal) =>
  signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);

type Payload = Record<string, unknown>;

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    throw error instanceof TypeError ? new NetworkError(error.message, { cause: error }) : error;
  }
}

// A header value is sent as Latin-1: the UTF-8 bytes of the key, one char per byte, reach the backend intact for any password.
export const adminHeader = (key: string) => String.fromCharCode(...new TextEncoder().encode(key));

export async function parseResponse<T = unknown>(r: Response): Promise<T> {
  if (r.ok) return r.json().catch(() => { throw new Error(UNREADABLE_RESPONSE); });
  const body = await r.json().catch(() => null);
  const detail = typeof body?.detail === 'string' ? body.detail : '';
  throw new Error(detail || `El servidor respondió con error ${r.status}`);
}

const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

// A save whose answer never arrived (dropped connection, timeout, 5xx, unreadable 2xx body) may have been
// written: the retry of the same payload reuses its key and the backend answers the stored result instead of
// inserting twice. Only an answer that settles it (a readable 2xx, or a 4xx refusal) closes the attempt, and a
// success on a path closes the other open attempts there: an old failed save must not turn a later identical
// one into a silent no-op. crypto.randomUUID is not used: it does not exist over plain http on a LAN.
const attempts = new Map<string, { key: string; at: number }>();

function attemptFor(fingerprint: string) {
  const previous = attempts.get(fingerprint);
  const reusable = previous && Date.now() - previous.at < S.meta.idempotencia_reuso_s * 1000;
  const attempt = reusable ? previous : { key: randomKey(), at: Date.now() };
  attempts.set(fingerprint, attempt);
  return attempt;
}

const closeAttempts = (path: string) => {
  for (const fingerprint of attempts.keys()) if (fingerprint.startsWith(`${path}\n`)) attempts.delete(fingerprint);
};

const unknownOutcome = (error: unknown) => new UnknownOutcomeError(errorMessage(error), { cause: error });

async function postJSON(path: string, body: Payload, adminKey: string, idempotent = false): Promise<WriteResult> {
  const fingerprint = `${path}\n${JSON.stringify(body)}`;
  const key = idempotent ? attemptFor(fingerprint).key : '';
  let r: Response;
  try {
    r = await send(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Key': adminHeader(adminKey),
        ...(key && { 'Idempotency-Key': key }),
      },
      body: JSON.stringify(body),
      signal: withTimeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw idempotent ? unknownOutcome(error) : error;
  }
  try {
    const result = await parseResponse<WriteResult>(r);
    if (idempotent) closeAttempts(path);
    return result;
  } catch (error) {
    if (!idempotent) throw error;
    if (r.ok || r.status >= 500) throw unknownOutcome(error);
    attempts.delete(fingerprint);
    throw error;
  }
}

export function postMovimiento(payload: Payload, adminKey: string) {
  return postJSON('/api/movimiento', payload, adminKey, true);
}

export function verifyAdmin(adminKey: string) {
  return postJSON('/api/auth/verify', {}, adminKey);
}

export function postFondo(payload: Payload, adminKey: string) {
  return postJSON('/api/fondo', payload, adminKey, true);
}

export function postParticipante(payload: Payload, adminKey: string) {
  return postJSON('/api/participante', payload, adminKey, true);
}

export function exportUrl() {
  return `${API_BASE_URL}/api/export`;
}

export async function postImportXlsx(file: File, adminKey: string): Promise<WriteResult> {
  const formData = new FormData();
  formData.append('file', file);
  let r: Response;
  try {
    r = await send(`${API_BASE_URL}/api/import`, {
      method: 'POST',
      headers: { 'X-Admin-Key': adminHeader(adminKey) },
      body: formData,
      signal: withTimeout(IMPORT_TIMEOUT_MS),
    });
  } catch (error) {
    throw new ImportOutcomeUnknownError(errorMessage(error), { cause: error });
  }
  try {
    return await parseResponse<WriteResult>(r);
  } catch (error) {
    throw r.ok || r.status >= 500 ? new ImportOutcomeUnknownError(errorMessage(error), { cause: error }) : error;
  }
}

const TRM_TIMEOUT_MS = 6000;
const TRM_CACHE_KEY = 'fondi:last-trm';

const TRM_CACHE_MAX_AGE_MS = 7 * 24 * 3600 * 1000;

function lastTrm(now = Date.now()) {
  try {
    const { trm, at } = JSON.parse(localStorage.getItem(TRM_CACHE_KEY) ?? 'null') ?? {};
    return Number.isFinite(trm) && trm > 0 && now - at <= TRM_CACHE_MAX_AGE_MS ? (trm as number) : null;
  } catch {
    return null;
  }
}

export async function fetchTRM() {
  try {
    const { trm, fresca } = await getJSON<TrmResponse>('/api/trm', {}, AbortSignal.timeout(TRM_TIMEOUT_MS));
    S.trm = trm;
    if (fresca) try { localStorage.setItem(TRM_CACHE_KEY, JSON.stringify({ trm, at: Date.now() })); } catch {}
    return { cached: !fresca };
  } catch {
    const cached = lastTrm();
    S.trm = cached;
    return { cached: true };
  }
}

function queryString(params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}

const getJSON = <T>(path: string, params: Record<string, string | number | undefined> = {}, signal?: AbortSignal) =>
  send(`${API_BASE_URL}${path}${queryString(params)}`, { signal: withTimeout(REQUEST_TIMEOUT_MS, signal) }).then(r => parseResponse<T>(r));

export const currentTrm = () => S.trm;

const trmParam = () => {
  const trm = currentTrm();
  return trm ? { trm } : {};
};

function postPreview<T>(path: string, body: Payload, signal?: AbortSignal): Promise<T> {
  return send(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: withTimeout(REQUEST_TIMEOUT_MS, signal),
  }).then(r => parseResponse<T>(r));
}

export const fetchMovementPreview = (body: Payload, signal?: AbortSignal) =>
  postPreview<MovementPreview>('/api/movimiento/preview', body, signal);

export const fetchConversionPreview = (body: Payload, signal?: AbortSignal) =>
  postPreview<ConversionPreview>('/api/movimiento/conversion', body, signal);

export const fetchFundPreview = ({ valor_total }: { valor_total: number }, signal?: AbortSignal) =>
  getJSON<FundPreview>('/api/fondo/preview', { valor_total }, signal);

type MovementsFilters = { person: string; type: string; query: string; period: string };

export function fetchMovementsView({ person, type, query, period }: MovementsFilters, signal?: AbortSignal) {
  return getJSON<MovementsView>('/api/movimientos/vista', { persona: person, tipo: type, q: query.trim(), periodo: period }, signal);
}

export function fetchParticipantPanel(name: string, signal?: AbortSignal) {
  return getJSON<ParticipantPanel>(`/api/participantes/${encodeURIComponent(name)}`, trmParam(), signal);
}

type AllResponse = { ahora: string; fondo: Fund; meta: Meta; avisos: Notice[]; participantes_resumen: string };
type TrmInfo = Awaited<ReturnType<typeof fetchTRM>>;
type HeroResponse = { rangos: Record<string, HeroRange> };

const fetchRateFigures = () => Promise.all([
  getJSON<FundSummary>('/api/resumen', trmParam()),
  getJSON<HeroResponse>('/api/grafica/hero', trmParam()),
]);

function applyRateFigures([resumen, hero]: Awaited<ReturnType<typeof fetchRateFigures>>) {
  S.resumen = resumen;
  S.hero = hero.rangos;
}

// The figures start at once with the rate the browser already has (none on the first load: the backend
// uses the last valuation's); they are asked again only if the TRM that settles later is a different one,
// so a slow third party never keeps the dashboard on skeletons.
let latestLoad = 0;

// Overlapping loads (Retry, a save while the rate settles) finish in any order: only the last one started writes S.
export async function fetchAll({ trm = true, onTrm }: { trm?: boolean; onTrm?: () => void } = {}) {
  const load = ++latestLoad;
  const trmReady: Promise<TrmInfo | null> = trm ? fetchTRM() : Promise.resolve(null);
  const usedRate = currentTrm();
  let error = null;
  try {
    const [data, participantes, figures] = await Promise.all([
      getJSON<AllResponse>('/api/all'),
      getJSON<Participant[]>('/api/participantes'),
      fetchRateFigures(),
    ]);

    if (load !== latestLoad) return { error: null, superseded: true, trm: trmReady };
    S.ahora = data.ahora;
    S.fondo = data.fondo;
    S.participantesResumen = data.participantes_resumen;
    S.participantes = participantes;
    S.meta = data.meta;
    S.avisos = data.avisos;
    applyRateFigures(figures);
  } catch (err) {
    if (load !== latestLoad) return { error: null, superseded: true, trm: trmReady };
    error = errorMessage(err);
  }
  if (!error) {
    void trmReady.then(async () => {
      if (load !== latestLoad || currentTrm() === usedRate) return;
      try {
        const figures = await fetchRateFigures();
        if (load !== latestLoad) return;
        applyRateFigures(figures);
        onTrm?.();
      } catch {}
    });
  }
  return { error, superseded: false, trm: trmReady };
}
