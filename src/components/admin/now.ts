import { S } from '../../state/state.js';
import { todayLocal } from '../../utils/dates.js';

export function localNow() {
  const date = new Date();
  const day = todayLocal(date);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return { day, time, iso: `${day}T${time}` };
}

export const currentTrm = () => S.trmReal ? S.trm : null;

export function pickedDateTime(mode: 'now' | 'custom', date: string, time: string) {
  if (mode === 'now') return localNow().iso;
  return date ? `${date}T${time || '00:00'}` : '';
}
