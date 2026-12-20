import { useState } from 'react';
import { localNow } from '../../../utils/dates';
import type { DateMode } from './types';

export function useDateTimePick() {
  const initial = useState(localNow)[0];
  const [mode, setMode] = useState<DateMode>('now');
  const [date, setDate] = useState(initial.day);
  const [time, setTime] = useState(initial.time);
  const fecha = mode === 'now' ? undefined : date ? `${date}T${time || '00:00'}` : '';
  return { mode, setMode, date, setDate, time, setTime, fecha };
}

export type DateTimePick = ReturnType<typeof useDateTimePick>;
