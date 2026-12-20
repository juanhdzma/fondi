import { useState, type KeyboardEvent } from 'react';
import { motion } from 'motion/react';
import { S } from '../../state/state';
import { verifyAdmin } from '../../api/backend';
import { errorMessage } from '../../utils/error-message';
import { springTransition, reveal } from '../../theme/motion';
import { Icon } from '../common/Icon';
import type { AdminActions } from './shared/useAdminActions';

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
        <input type="password" autoComplete="current-password" aria-label="Clave de acceso" aria-invalid={Boolean(authError)} aria-describedby="auth-error" placeholder="••••••••" value={keyInput} onChange={event => setKeyInput(event.target.value)} onKeyDown={pressEnter} />
        <button className="btn btn-green" disabled={busy === 'auth'} onClick={() => void unlock()}>{busy === 'auth' ? 'Verificando...' : 'Entrar'}</button>
      </div>
      <div className="err-msg" id="auth-error" role="alert">{authError}</div>
      <p className="admin-lock-hint">{S.meta.auth_aviso}</p>
    </motion.div>
  );
}
