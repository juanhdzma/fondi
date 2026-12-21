import { useState } from 'react';
import { localNow } from '../../../utils/dates';
import type { DateMode } from './types';

export function useDateTimePick() {
  const [mode, setCurrentMode] = useState<DateMode>('now');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');

  const setMode = (next: DateMode) => {
    if (next === 'custom' && mode === 'now') {
      const now = localNow();
      setDate(now.day);
      setTime(now.time);
    }
    setCurrentMode(next);
  };

  const shownTime = time || '00:00';
  const fecha = mode === 'now' ? undefined : date ? `${date}T${shownTime}` : '';
  const error = fecha === '' ? 'Selecciona una fecha' : '';
  return { mode, setMode, date, setDate, time, shownTime, setTime, fecha, error, reset: () => setCurrentMode('now') };
}

export type DateTimePick = ReturnType<typeof useDateTimePick>;
