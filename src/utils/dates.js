// Fecha de hoy en hora LOCAL. Con toISOString() se obtiene la fecha en UTC: en Colombia
// (GMT-5) después de las 19:00 eso ya es el día siguiente, y todo quedaba fechado mañana.
export function todayLocal(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Normaliza cualquier formato de fecha del Sheet → YYYY-MM-DD o YYYY-MM-DDTHH:MM
export function normDate(s) {
  if (!s) return '';
  s = String(s).trim();
  // ISO con T o espacio: "2026-06-14T17:56" / "2026-06-14 17:56:00" / "2026-06-16 8:43"
  const conHora = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})/);
  if (conHora) return `${conHora[1]}T${conHora[2].padStart(2, '0')}:${conHora[3]}`;
  // ISO solo fecha: "2026-06-14"
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // DD/MM/YYYY o DD-MM-YYYY con hora opcional
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[\s,]+(\d{1,2}:\d{2}))?/);
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    return m[4] ? `${iso}T${m[4].padStart(5,'0')}` : iso;
  }
  return s;
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const MONTH_SHORT = new Intl.DateTimeFormat('es-CO', { month: 'short' });

export function sortByDate(rows) {
  return [...rows].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
}

export function monthYearParts(monthKey) {
  const date = new Date(`${monthKey}-01T12:00:00`);
  const month = MONTH_SHORT.format(date).replace('.', '');
  return [month.charAt(0).toUpperCase() + month.slice(1), String(date.getFullYear())];
}

export function fmtDateShort(s) {
  if (!s) return '—';
  const iso = normDate(s).split('T')[0];
  const d = new Date(iso + 'T12:00:00');
  if (isNaN(d)) return '—';
  return `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`;
}

const LONG_DATE = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });

export function greeting(now = new Date()) {
  const hour = now.getHours();
  const hello = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `${hello} · ${LONG_DATE.format(now)}`;
}

export function daysSince(fecha, now = new Date()) {
  const iso = normDate(fecha);
  const then = new Date(iso.includes('T') ? iso : `${iso}T12:00`);
  if (isNaN(then)) return null;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(then.getFullYear(), then.getMonth(), then.getDate());
  return Math.round((start - day) / 86400000);
}

export function freshness(fecha, now = new Date()) {
  const days = daysSince(fecha, now);
  if (days === null) return '';
  const ago = days <= 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`;
  const time = normDate(fecha).split('T')[1];
  return `Actualizado ${ago} · última valuación ${fmtDateShort(fecha)}${time ? `, ${time.slice(0, 5)}` : ''}`;
}

export function shiftToCurrentWeek(rows, lastFecha, now = new Date()) {
  const weeks = Math.max(0, Math.floor(daysSince(lastFecha, now) / 7));
  return rows.map(row => {
    const d = new Date(`${row.fecha}T12:00`);
    d.setDate(d.getDate() + weeks * 7);
    return { ...row, fecha: todayLocal(d) };
  });
}
