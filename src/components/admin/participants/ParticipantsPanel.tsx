import { AnimatePresence, motion } from 'motion/react';
import { exportUrl } from '../../../api/backend';
import { S } from '../../../state/state';
import { quickTransition, staggered, reveal } from '../../../theme/motion';
import { Icon } from '../../common/Icon';
import { ParticipantsTable } from './ParticipantsTable';
import { StatusText } from '../shared/StatusText';
import type { Status } from '../shared/types';
import type { ParticipantsState } from './useParticipants';

export function ParticipantsPanel({ state, status, busy, locked = false }: { state: ParticipantsState; status?: Status; busy: boolean; locked?: boolean }) {
  const { open, setOpen, active, newName, setNewName, setRemoveName, toggleVisibility, add } = state;
  return (
    <motion.section className="card admin-settings" aria-label="Otras tareas" {...reveal(staggered(1))}>
      <button type="button" className="settings-row" aria-expanded={open} aria-controls="settings-participants" onClick={() => setOpen(!open)}>
        <Icon name="users" className="ic" />
        <span className="settings-text"><b>Participantes</b><small>{S.participantesResumen}</small></span>
        <span className={`settings-chevron${open ? ' open' : ''}`}><Icon name="chevron" className="ic" /></span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="participants" id="settings-participants" className="settings-panel" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={quickTransition}>
            {active.length ? (
              <ParticipantsTable participants={active} disabled={busy || locked} onToggle={participant => void toggleVisibility(participant)} onRemove={setRemoveName} />
            ) : <div className="form-hint">Sin participantes — agrega el primero abajo.</div>}
            <div className="form-group add-participant">
              <label className="form-label" htmlFor="f-nuevo-participante">Nuevo participante</label>
              <form className="input-row" onSubmit={event => { event.preventDefault(); void add(); }}>
                <input className="form-input input-flex" id="f-nuevo-participante" maxLength={S.meta.nombre_max || undefined} placeholder="Nombre" value={newName} onChange={event => setNewName(event.target.value)} />
                <button className="btn btn-green" type="submit" disabled={busy || locked}>Agregar</button>
              </form>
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
