import { API_BASE_URL } from '../state/config';
import { DEFAULT_META, EMPTY_FONDO, S } from '../state/state';
import type { Aviso, Fondo, FundPreview, HeroRange, Meta, MovementPreview, MovementsView, Participant, ParticipantPanel, Resumen } from '../state/state';
import { todayLocal } from '../utils/dates';

export type WriteResult = { ok: boolean; message: string };
type Payload = Record<string, unknown>;

const STATUS_MESSAGES: Record<number, string> = {
  401: 'La clave de administrador no es correcta',
  413: 'El archivo es demasiado grande',
  429: 'Demasiados intentos fallidos, espera unos minutos',
};

export async function parseResponse<T = unknown>(r: Response): Promise<T> {
  if (r.ok) return r.json();
  const body = await r.json().catch(() => null);
  const detail = typeof body?.detail === 'string' ? body.detail : '';
  throw new Error(detail || STATUS_MESSAGES[r.status] || `El servidor respondió con error ${r.status}`);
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

// El backend consulta datos.gov.co con su propio timeout y caché; si no responde en este margen
// (más que los 4 s del backend) la página no se queda en skeleton por una TRM que tiene fallback.
const TRM_TIMEOUT_MS = 6000;
const FALLBACK_TRM = 4000;
const TRM_CACHE_KEY = 'fondi:last-trm';

function ultimaTrm() {
  try {
    const trm = Number(localStorage.getItem(TRM_CACHE_KEY));
    return Number.isFinite(trm) && trm > 0 ? trm : null;
  } catch {
    return null;
  }
}

// `real` distingue una TRM verdadera (del backend o la caché local) del valor de emergencia, que
// nunca se guarda ni se manda al backend. `cached` es true si la tasa no es la del día.
export async function fetchTRM() {
  try {
    const { trm, fresca } = await fetch(`${API_BASE_URL}/api/trm`, { signal: AbortSignal.timeout(TRM_TIMEOUT_MS) }).then(r => parseResponse<{ trm: number; fresca: boolean }>(r));
    if (!Number.isFinite(trm) || trm <= 0) throw new Error('TRM inválida');
    S.trm = trm;
    S.trmReal = true;
    try { localStorage.setItem(TRM_CACHE_KEY, String(trm)); } catch {}
    return { cached: !fresca, real: true };
  } catch {
    const cached = ultimaTrm();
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

const trmParam = () => (S.trmReal && S.trm ? { trm: S.trm } : {});

const resumenUrl = () => `${API_BASE_URL}/api/resumen${queryString(trmParam())}`;

const heroUrl = () => `${API_BASE_URL}/api/grafica/hero${queryString({ ...trmParam(), hoy: todayLocal() })}`;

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

export const fetchFundPreview = ({ valor_total }: { valor_total: number }, signal?: AbortSignal) =>
  fetch(`${API_BASE_URL}/api/fondo/preview${queryString({ valor_total })}`, { signal }).then(r => parseResponse<FundPreview>(r));

type MovementsFilters = { person: string; type: string; query: string; period: string };

export function fetchMovementsView({ person, type, query, period }: MovementsFilters, signal?: AbortSignal) {
  const params = { persona: person, tipo: type === 'all' ? '' : type, q: query.trim(), periodo: period === 'todo' ? '' : period, hoy: todayLocal() };
  return fetch(`${API_BASE_URL}/api/movimientos/vista${queryString(params)}`, { signal }).then(r => parseResponse<MovementsView>(r));
}

export function fetchParticipantPanel(name: string, signal?: AbortSignal) {
  const params = { ...trmParam(), hoy: todayLocal() };
  return fetch(`${API_BASE_URL}/api/participantes/${encodeURIComponent(name)}${queryString(params)}`, { signal }).then(r => parseResponse<ParticipantPanel>(r));
}

type AllResponse = { fondo?: Fondo; meta?: Partial<Meta>; avisos?: Aviso[] };

export async function fetchAll({ trm = true } = {}) {
  // La TRM va en paralelo, no antes: nunca rechaza (tiene fallback) y los datos del fondo no
  // dependen de ella, así que no tiene por qué demorar el render.
  const trmListo = trm ? fetchTRM() : Promise.resolve(null);
  let error = null;
  try {
    const load = <T>(url: string) => fetch(url).then(r => parseResponse<T>(r));
    const afterTrm = <T>(url: () => string) => trmListo.then(() => load<T>(url()));
    const [data, resumen, participantes, heroData] = await Promise.all([
      load<AllResponse>(`${API_BASE_URL}/api/all`),
      afterTrm<Resumen>(resumenUrl),
      load<Participant[]>(`${API_BASE_URL}/api/participantes`),
      afterTrm<{ rangos: Record<string, HeroRange> }>(heroUrl),
    ]);

    S.fondo = data.fondo ?? EMPTY_FONDO;
    S.participantes = participantes;
    S.meta = { ...DEFAULT_META, ...data.meta };
    S.avisos = data.avisos ?? [];
    S.resumen = resumen;
    S.hero = heroData.rangos;
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  return { error, trm: await trmListo };
}
