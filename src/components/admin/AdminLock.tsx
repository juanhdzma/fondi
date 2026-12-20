import { useState, type KeyboardEvent } from 'react';
import { motion } from 'motion/react';
import { S } from '../../state/state.js';
import { verifyAdmin } from '../../api/backend.js';
import { errorMessage } from '../../utils/error-message';
import { pluralize } from '../../utils/plural';
import { springTransition, reveal } from '../../theme/motion';
import { Icon } from '../common/Icon';
import type { AdminActions } from './useAdminActions';

export function AdminLock({ actions, onUnlock }: { actions: AdminActions; onUnlock: (key: string) => void }) {
  const [keyInput, setKeyInput] = useState('');
  const [authError, setAuthError] = useState('');
  const { busy, run } = actions;

  const unlock = async () => {
    if (!keyInput) {
      setAuthError('Ingresa la clave');
      return;
    }
    await run('auth', async () => {
      setAuthError('');
      try {
        await verifyAdmin(keyInput);
        onUnlock(keyInput);
      } catch (error) {
        setAuthError(errorMessage(error));
      }
    });
  };

  const pressEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') void unlock();
  };

  return (
    <motion.div className="admin-lock" {...reveal(springTransition)}>
      <div className="admin-lock-kicker"><Icon name="lock" className="ic" /> Administración</div>
      <h1 className="admin-title">Ingresa la clave</h1>
      <div className={`admin-lock-field${authError ? ' err' : ''}`}>
        <input type="password" autoComplete="current-password" aria-label="Clave de acceso" placeholder="••••••••" value={keyInput} onChange={event => setKeyInput(event.target.value)} onKeyDown={pressEnter} />
        <button className="btn btn-green" disabled={busy === 'auth'} onClick={() => void unlock()}>{busy === 'auth' ? 'Verificando...' : 'Entrar'}</button>
      </div>
      <div className="err-msg" role="alert">{authError}</div>
      <p className="admin-lock-hint">Tras {pluralize(S.meta.auth_max_fails, 'intento fallido', 'intentos fallidos')} en {pluralize(Math.round(S.meta.auth_window_s / 60), 'minuto', 'minutos')}, el acceso se bloquea unos minutos.</p>
    </motion.div>
  );
}
