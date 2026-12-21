import { motion } from 'motion/react';
import { staggered, reveal } from '../../../theme/motion';
import { Icon } from '../../common/Icon';
import { StatusText } from '../shared/StatusText';
import type { Status } from '../shared/types';
import type { ImportState } from './useImport';

export function ImportPanel({ state, status, busy, locked = false }: { state: ImportState; status?: Status; busy: boolean; locked?: boolean }) {
  const { inputRef, file, request, choose } = state;
  return (
    <motion.section className="card admin-settings" aria-label="Restaurar datos" {...reveal(staggered(2))}>
      <button type="button" className="settings-row danger" disabled={busy || locked} onClick={request}>
        <Icon name="upload" className="ic" />
        <span className="settings-text"><b>{busy ? 'Restaurando...' : 'Restaurar desde archivo'}</b><small>Reemplaza todos los datos; el backend crea un backup antes</small></span>
        <span className="settings-chevron"><Icon name="chevron" className="ic" /></span>
      </button>
      <input ref={inputRef} key={file?.name || 'empty'} hidden type="file" accept=".xlsx" onChange={event => choose(event.target.files?.[0] || null)} />
      <StatusText status={status} />
    </motion.section>
  );
}
