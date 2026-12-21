import { S } from '../../../state/state';
import type { DateTimePick } from './useDateTimePick';

export function DateTimeField({ pick }: { pick: DateTimePick }) {
  const { mode, setMode, date, setDate, time, setTime } = pick;
  return (
    <details className="date-options" open={mode === 'custom'} onToggle={event => setMode(event.currentTarget.open ? 'custom' : 'now')}>
      <summary>{mode === 'custom' ? 'Fecha personalizada' : 'Cambiar fecha y hora'}</summary>
      <div className="datetime-row" role="group" aria-label="Fecha y hora personalizadas">
        <label className="datetime-field"><span>Fecha</span><input className="form-input" type="date" value={date} min={S.fondo.fecha_minima?.slice(0, 10)} onChange={event => setDate(event.target.value)} /></label>
        <label className="datetime-field"><span>Hora</span><input className="form-input" type="time" value={time} onChange={event => setTime(event.target.value)} /></label>
      </div>
    </details>
  );
}
