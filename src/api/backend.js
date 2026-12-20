import { API_BASE_URL, MOCK_MODE, MOCK_HISTORIAL, MOCK_MOVIMIENTOS } from '../state/config.js';
import { DEFAULT_META, EMPTY_RESUMEN, S } from '../state/state.js';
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

// datos.gov.co es un tercero fuera de nuestro control: sin timeout, un día que responda lento
// el fetch se queda colgado el default del browser (decenas de segundos) — y como el
// dashboard espera por él, la página entera se queda en skeleton por una TRM que tiene fallback.
const TRM_TIMEOUT_MS = 4000;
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

// `real` distingue una TRM verdadera (datos.gov.co o su caché) del valor de emergencia, que nunca
// se guarda ni se manda al backend.
export async function fetchTRM() {
  try {
    const r = await fetch('https://www.datos.gov.co/resource/32sa-8pi3.json?$limit=1&$order=vigenciadesde+DESC',
      { signal: AbortSignal.timeout(TRM_TIMEOUT_MS) });
    if (!r.ok) throw new Error(`TRM ${r.status}`);
    const d = await r.json();
    const trm = parseFloat(d[0]?.valor);
    if (!Number.isFinite(trm) || trm <= 0) throw new Error('TRM inválida');
    S.trm = trm;
    S.trmReal = true;
    try { localStorage.setItem(TRM_CACHE_KEY, String(trm)); } catch {}
    return { cached: false, real: true };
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
    let historial, movimientos, participantes = [], meta = DEFAULT_META, avisos = [], resumen = EMPTY_RESUMEN;
    if (MOCK_MODE) {
      const last = MOCK_HISTORIAL.at(-1).fecha;
      historial = shiftToCurrentWeek(MOCK_HISTORIAL, last);
      movimientos = shiftToCurrentWeek(MOCK_MOVIMIENTOS, last);
    } else {
      const loadAll = () => fetch(`${API_BASE_URL}/api/all`).then(parseResponse);
      const loadResumen = () => trmListo.then(() => fetch(resumenUrl())).then(parseResponse);
      const loadParticipantes = () => fetch(`${API_BASE_URL}/api/participantes`).then(parseResponse);
      let data;
      [data, resumen, participantes] = await Promise.all([loadAll(), loadResumen(), loadParticipantes()]);
      historial = data.historial;
      movimientos = data.movimientos;
      meta = data.meta ?? DEFAULT_META;
      avisos = data.avisos ?? [];
    }

    // El backend es un log append-only: el admin puede backdatear una valuación
    // (fecha anterior a la última fila), así que no queda garantizado el orden cronológico.
    const historialOrdenado = [...historial].sort((a, b) => a.fecha.localeCompare(b.fecha));

    // Un registro por día: si hay varias valuaciones el mismo día, se queda la más reciente
    // (evita que el eje x del chart repita el mismo día con zigzag entre horas).
    const porDia = new Map();
    for (const h of historialOrdenado) porDia.set(h.fecha.slice(0, 10), h);
    S.historial = [...porDia.values()];

    S.movimientos = movimientos;
    S.participantes = participantes;
    S.meta = { ...DEFAULT_META, ...meta };
    S.avisos = avisos;
    S.resumen = resumen;

  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  return { error, trm: await trmListo };
}
