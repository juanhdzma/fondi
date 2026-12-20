import { API_BASE_URL, MOCK_MODE, MOCK_HISTORIAL, MOCK_MOVIMIENTOS } from '../state/config.js';
import { DEFAULT_META, EMPTY_FONDO, EMPTY_RESUMEN, S } from '../state/state.js';
import { shiftToCurrentWeek, todayLocal } from '../utils/dates.js';

const STATUS_MESSAGES = {
  401: 'La clave de administrador no es correcta',
  413: 'El archivo es demasiado grande',
  429: 'Demasiados intentos fallidos, espera unos minutos',
};

export async function parseResponse(r) {
  if (r.ok) return r.json();
  const body = await r.json().catch(() => null);
  const detail = typeof body?.detail === 'string' ? body.detail : '';
  throw new Error(detail || STATUS_MESSAGES[r.status] || `El servidor respondió con error ${r.status}`);
}

async function postJSON(path, body, adminKey) {
  const r = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Key': adminKey },
    body: JSON.stringify(body),
  });
  return parseResponse(r);
}

export function postMovimiento(payload, adminKey) {
  return postJSON('/api/movimiento', payload, adminKey);
}

export function verifyAdmin(adminKey) {
  return postJSON('/api/auth/verify', {}, adminKey);
}

export function postFondo(payload, adminKey) {
  return postJSON('/api/fondo', payload, adminKey);
}

export function postParticipante(payload, adminKey) {
  return postJSON('/api/participante', payload, adminKey);
}

export function exportUrl() {
  return `${API_BASE_URL}/api/export`;
}

export async function postImportXlsx(file, adminKey) {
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
    const { trm, fresca } = await fetch(`${API_BASE_URL}/api/trm`, { signal: AbortSignal.timeout(TRM_TIMEOUT_MS) }).then(parseResponse);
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

function queryString(params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `?${text}` : '';
}

const trmParam = () => (S.trmReal && S.trm ? { trm: S.trm } : {});

const resumenUrl = () => `${API_BASE_URL}/api/resumen${queryString(trmParam())}`;

const heroUrl = () => `${API_BASE_URL}/api/grafica/hero${queryString({ ...trmParam(), hoy: todayLocal() })}`;

function postPreview(path, body, signal) {
  return fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  }).then(parseResponse);
}

export const fetchMovementPreview = (body, signal) => postPreview('/api/movimiento/preview', body, signal);

export const fetchFundPreview = ({ valor_total }, signal) =>
  fetch(`${API_BASE_URL}/api/fondo/preview${queryString({ valor_total })}`, { signal }).then(parseResponse);

export function fetchMovementsView({ person, type, query, period }, signal) {
  const params = { persona: person, tipo: type === 'all' ? '' : type, q: query.trim(), periodo: period === 'todo' ? '' : period, hoy: todayLocal() };
  return fetch(`${API_BASE_URL}/api/movimientos/vista${queryString(params)}`, { signal }).then(parseResponse);
}

export function fetchParticipantPanel(name, signal) {
  const params = { ...trmParam(), hoy: todayLocal() };
  return fetch(`${API_BASE_URL}/api/participantes/${encodeURIComponent(name)}${queryString(params)}`, { signal }).then(parseResponse);
}

export async function fetchAll({ trm = true } = {}) {
  // La TRM va en paralelo, no antes: nunca rechaza (tiene fallback) y los datos del fondo no
  // dependen de ella, así que no tiene por qué demorar el render.
  const trmListo = trm ? fetchTRM() : Promise.resolve(null);
  let error = null;
  try {
    let fondo = EMPTY_FONDO, participantes = [], meta = DEFAULT_META, avisos = [], resumen = EMPTY_RESUMEN, hero = {};
    if (MOCK_MODE) {
      const last = MOCK_HISTORIAL.at(-1).fecha;
      const historial = shiftToCurrentWeek(MOCK_HISTORIAL, last);
      const movimientos = shiftToCurrentWeek(MOCK_MOVIMIENTOS, last);
      fondo = { ultima: historial.at(-1), cuotas_circ: movimientos.reduce((total, m) => total + m.cuotas, 0), precio_cuota: historial.at(-1).precio_cuota };
    } else {
      const loadAll = () => fetch(`${API_BASE_URL}/api/all`).then(parseResponse);
      const afterTrm = url => trmListo.then(() => fetch(url())).then(parseResponse);
      const loadParticipantes = () => fetch(`${API_BASE_URL}/api/participantes`).then(parseResponse);
      let data, heroData;
      [data, resumen, participantes, heroData] = await Promise.all([loadAll(), afterTrm(resumenUrl), loadParticipantes(), afterTrm(heroUrl)]);
      fondo = data.fondo ?? EMPTY_FONDO;
      meta = data.meta ?? DEFAULT_META;
      avisos = data.avisos ?? [];
      hero = heroData.rangos;
    }

    S.fondo = fondo;
    S.participantes = participantes;
    S.meta = { ...DEFAULT_META, ...meta };
    S.avisos = avisos;
    S.resumen = resumen;
    S.hero = hero;
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  return { error, trm: await trmListo };
}
