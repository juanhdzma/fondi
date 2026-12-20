import { API_BASE_URL } from '../state/config';
import { EMPTY_FUND, EMPTY_META, S } from '../state/state';
import type { ConversionPreview, Fund, FundPreview, FundSummary, HeroRange, Meta, MovementPreview, MovementsView, Notice, Participant, ParticipantPanel } from '../state/state';

export type WriteResult = { ok: boolean; message: string };
type Payload = Record<string, unknown>;

export async function parseResponse<T = unknown>(r: Response): Promise<T> {
  if (r.ok) return r.json();
  const body = await r.json().catch(() => null);
  const detail = typeof body?.detail === 'string' ? body.detail : '';
  throw new Error(detail || `El servidor respondió con error ${r.status}`);
}

async function postJSON(path: string, body: Payload, adminKey: string): Promise<WriteResult> {
  const r = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Key': adminKey },
    body: JSON.stringify(body),
  });
  return parseResponse(r);
}

export function postMovimiento(payload: Payload, adminKey: string) {
  return postJSON('/api/movimiento', payload, adminKey);
}

export function verifyAdmin(adminKey: string) {
  return postJSON('/api/auth/verify', {}, adminKey);
}

export function postFondo(payload: Payload, adminKey: string) {
  return postJSON('/api/fondo', payload, adminKey);
}

export function postParticipante(payload: Payload, adminKey: string) {
  return postJSON('/api/participante', payload, adminKey);
}

export function exportUrl() {
  return `${API_BASE_URL}/api/export`;
}

export async function postImportXlsx(file: File, adminKey: string): Promise<WriteResult> {
  const formData = new FormData();
  formData.append('file', file);
  const r = await fetch(`${API_BASE_URL}/api/import`, {
    method: 'POST',
    headers: { 'X-Admin-Key': adminKey },
    body: formData,
  });
  return parseResponse(r);
}

const TRM_TIMEOUT_MS = 6000;
const FALLBACK_TRM = 4000;
const TRM_CACHE_KEY = 'fondi:last-trm';

function lastTrm() {
  try {
    const trm = Number(localStorage.getItem(TRM_CACHE_KEY));
    return Number.isFinite(trm) && trm > 0 ? trm : null;
  } catch {
    return null;
  }
}

export async function fetchTRM() {
  try {
    const { trm, fresca } = await fetch(`${API_BASE_URL}/api/trm`, { signal: AbortSignal.timeout(TRM_TIMEOUT_MS) }).then(r => parseResponse<{ trm: number; fresca: boolean }>(r));
    if (!Number.isFinite(trm) || trm <= 0) throw new Error('TRM inválida');
    S.trm = trm;
    S.trmReal = true;
    try { localStorage.setItem(TRM_CACHE_KEY, String(trm)); } catch {}
    return { cached: !fresca, real: true };
  } catch {
    const cached = lastTrm();
    S.trm = cached || FALLBACK_TRM;
    S.trmReal = cached !== null;
    return { cached: true, real: S.trmReal };
  }
}

function queryString(params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}

export const currentTrm = () => (S.trmReal ? S.trm : null);

const trmParam = () => {
  const trm = currentTrm();
  return trm ? { trm } : {};
};

const summaryUrl = () => `${API_BASE_URL}/api/resumen${queryString(trmParam())}`;

const heroUrl = () => `${API_BASE_URL}/api/grafica/hero${queryString(trmParam())}`;

function postPreview<T>(path: string, body: Payload, signal?: AbortSignal): Promise<T> {
  return fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  }).then(r => parseResponse<T>(r));
}

export const fetchMovementPreview = (body: Payload, signal?: AbortSignal) =>
  postPreview<MovementPreview>('/api/movimiento/preview', body, signal);

export const fetchConversionPreview = (body: Payload, signal?: AbortSignal) =>
  postPreview<ConversionPreview>('/api/movimiento/conversion', body, signal);

export const fetchFundPreview = ({ valor_total }: { valor_total: number }, signal?: AbortSignal) =>
  fetch(`${API_BASE_URL}/api/fondo/preview${queryString({ valor_total })}`, { signal }).then(r => parseResponse<FundPreview>(r));

type MovementsFilters = { person: string; type: string; query: string; period: string };

export function fetchMovementsView({ person, type, query, period }: MovementsFilters, signal?: AbortSignal) {
  const params = { persona: person, tipo: type, q: query.trim(), periodo: period };
  return fetch(`${API_BASE_URL}/api/movimientos/vista${queryString(params)}`, { signal }).then(r => parseResponse<MovementsView>(r));
}

export function fetchParticipantPanel(name: string, signal?: AbortSignal) {
  return fetch(`${API_BASE_URL}/api/participantes/${encodeURIComponent(name)}${queryString(trmParam())}`, { signal }).then(r => parseResponse<ParticipantPanel>(r));
}

type AllResponse = { fondo?: Fund; meta?: Partial<Meta>; avisos?: Notice[]; participantes_resumen?: string };

export async function fetchAll({ trm = true } = {}) {
  const trmReady = trm ? fetchTRM() : Promise.resolve(null);
  let error = null;
  try {
    const load = <T>(url: string) => fetch(url).then(r => parseResponse<T>(r));
    const afterTrm = <T>(url: () => string) => trmReady.then(() => load<T>(url()));
    const [data, resumen, participantes, heroData] = await Promise.all([
      load<AllResponse>(`${API_BASE_URL}/api/all`),
      afterTrm<FundSummary>(summaryUrl),
      load<Participant[]>(`${API_BASE_URL}/api/participantes`),
      afterTrm<{ rangos: Record<string, HeroRange> }>(heroUrl),
    ]);

    S.fondo = data.fondo ?? EMPTY_FUND;
    S.participantesResumen = data.participantes_resumen ?? '';
    S.participantes = participantes;
    S.meta = { ...EMPTY_META, ...data.meta };
    S.avisos = data.avisos ?? [];
    S.resumen = resumen;
    S.hero = heroData.rangos;
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  return { error, trm: await trmReady };
}
