export function todayLocal(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function localNow() {
  const date = new Date();
  const day = todayLocal(date);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return { day, time };
}

export function normDate(s: unknown) {
  if (!s) return '';
  const text = String(s).trim();
  const withTime = text.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})/);
  return withTime ? `${withTime[1]}T${withTime[2].padStart(2, '0')}:${withTime[3]}` : text;
}

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function fmtDateShort(s: string | null | undefined) {
  if (!s) return '—';
  const iso = normDate(s).split('T')[0];
  const d = new Date(iso + 'T12:00:00');
  if (isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
}

const LONG_DATE = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });

export function greeting(now = new Date()) {
  const hour = now.getHours();
  const hello = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `${hello} · ${LONG_DATE.format(now)}`;
}
