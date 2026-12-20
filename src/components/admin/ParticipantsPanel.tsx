import { AnimatePresence, motion } from 'motion/react';
import { exportUrl } from '../../api/backend.js';
import { pluralize } from '../../utils/plural';
import { quickTransition, staggered, reveal } from '../../theme/motion';
import { Icon } from '../common/Icon';
import { ParticipantsTable } from './ParticipantsTable';
import { StatusText } from './StatusText';
import type { Status } from './types';
import type { ParticipantsState } from './useParticipants';

export function ParticipantsPanel({ state, status, busy }: { state: ParticipantsState; status?: Status; busy: boolean }) {
  const { open, setOpen, active, hiddenCount, newName, setNewName, setRemoveName, toggleVisibility, add } = state;
  return (
    <motion.section className="card admin-settings" aria-label="Otras tareas" {...reveal(staggered(1))}>
      <button type="button" className="settings-row" aria-expanded={open} aria-controls="settings-participants" onClick={() => setOpen(!open)}>
        <Icon name="users" className="ic" />
        <span className="settings-text"><b>Participantes</b><small>{pluralize(active.length, 'activo', 'activos')}{hiddenCount ? ` · ${pluralize(hiddenCount, 'oculto', 'ocultos')}` : ''}</small></span>
        <span className={`settings-chevron${open ? ' open' : ''}`}><Icon name="chevron" className="ic" /></span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="participants" id="settings-participants" className="settings-panel" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={quickTransition}>
            {active.length ? (
              <ParticipantsTable participants={active} disabled={busy} onToggle={participant => void toggleVisibility(participant)} onRemove={setRemoveName} />
            ) : <div className="form-hint">Sin participantes — agrega el primero abajo.</div>}
            <div className="form-group add-participant">
              <label className="form-label" htmlFor="f-nuevo-participante">Nuevo participante</label>
              <div className="input-row">
                <input className="form-input input-flex" id="f-nuevo-participante" placeholder="Nombre" value={newName} onChange={event => setNewName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void add(); }} />
                <button className="btn btn-green" disabled={busy} onClick={() => void add()}>Agregar</button>
              </div>
            </div>
            <StatusText status={status} />
          </motion.div>
        )}
      </AnimatePresence>
      <a className="settings-row" href={exportUrl()}>
        <Icon name="download" className="ic" />
        <span className="settings-text"><b>Exportar respaldo</b><small>.xlsx con las 3 tablas · Safari puede pedir permiso</small></span>
        <span className="settings-chevron"><Icon name="chevron" className="ic" /></span>
      </a>
    </motion.section>
  );
}
