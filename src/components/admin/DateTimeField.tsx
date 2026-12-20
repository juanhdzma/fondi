import type { DateMode } from './types';

export function DateTimeField({ mode, setMode, date, setDate, time, setTime }: {
  mode: DateMode;
  setMode: (mode: DateMode) => void;
  date: string;
  setDate: (date: string) => void;
  time: string;
  setTime: (time: string) => void;
}) {
  return (
    <details className="date-options" onToggle={event => setMode(event.currentTarget.open ? 'custom' : 'now')}>
      <summary>{mode === 'custom' ? 'Fecha personalizada' : 'Cambiar fecha y hora'}</summary>
      <div className="datetime-row" role="group" aria-label="Fecha y hora personalizadas">
        <label className="datetime-field"><span>Fecha</span><input className="form-input" type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
        <label className="datetime-field"><span>Hora</span><input className="form-input" type="time" value={time} onChange={event => setTime(event.target.value)} /></label>
      </div>
    </details>
  );
}
