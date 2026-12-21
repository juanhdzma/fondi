import { S } from '../state/state';

export function todayLocal(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The backend rejects future dates by Colombia's clock, so the prefill uses its "now" (always in the past by then).
export function localNow() {
  if (S.ahora) {
    const [day, time] = S.ahora.split('T');
    return { day, time };
  }
  const date = new Date();
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return { day: todayLocal(date), time };
}

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function fmtDay(d: Date) {
  return isNaN(d.getTime()) ? '—' : `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
}

// Noon, not midnight: a day label must not slip to the previous day around a daylight-saving shift.
export const toTimestamp = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`).getTime();

export function fmtDateShort(s: string | null | undefined) {
  return s ? fmtDay(new Date(toTimestamp(s))) : '—';
}

const LONG_DATE = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });

export function greeting(now = new Date()) {
  const hour = now.getHours();
  const hello = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `${hello} · ${LONG_DATE.format(now)}`;
}
