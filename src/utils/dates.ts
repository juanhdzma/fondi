// Fecha de hoy en hora LOCAL. Con toISOString() se obtiene la fecha en UTC: en Colombia
// (GMT-5) después de las 19:00 eso ya es el día siguiente, y todo quedaba fechado mañana.
export function todayLocal(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// El backend guarda YYYY-MM-DD o YYYY-MM-DDTHH:MM[:SS]; esto recorta los segundos y tolera filas viejas con espacio.
export function normDate(s: unknown) {
  if (!s) return '';
  const text = String(s).trim();
  const withTime = text.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})/);
  return withTime ? `${withTime[1]}T${withTime[2].padStart(2, '0')}:${withTime[3]}` : text;
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const MONTH_SHORT = new Intl.DateTimeFormat('es-CO', { month: 'short' });

export function monthYearParts(monthKey: string) {
  const date = new Date(`${monthKey}-01T12:00:00`);
  const month = MONTH_SHORT.format(date).replace('.', '');
  return [month.charAt(0).toUpperCase() + month.slice(1), String(date.getFullYear())];
}

export function fmtDateShort(s: string | null | undefined) {
  if (!s) return '—';
  const iso = normDate(s).split('T')[0];
  const d = new Date(iso + 'T12:00:00');
  if (isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`;
}

const LONG_DATE = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });

export function greeting(now = new Date()) {
  const hour = now.getHours();
  const hello = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `${hello} · ${LONG_DATE.format(now)}`;
}

export function daysSince(fecha: string, now = new Date()) {
  const iso = normDate(fecha);
  const then = new Date(iso.includes('T') ? iso : `${iso}T12:00`);
  if (isNaN(then.getTime())) return null;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(then.getFullYear(), then.getMonth(), then.getDate());
  return Math.round((start.getTime() - day.getTime()) / 86400000);
}

export function freshness(fecha: string, now = new Date()) {
  const days = daysSince(fecha, now);
  if (days === null) return '';
  const ago = days <= 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`;
  const time = normDate(fecha).split('T')[1];
  return `Actualizado ${ago} · última valuación ${fmtDateShort(fecha)}${time ? `, ${time.slice(0, 5)}` : ''}`;
}
