import { motion } from 'motion/react';
import { springTransition, reveal } from '../../theme/motion';
import { Icon } from './Icon';

export function LoadError({ message, hasData, onRetry }: { message: string; hasData: boolean; onRetry: () => void }) {
  if (hasData) {
    return (
      <div className="stale-note" role="alert">
        <span>No se pudo actualizar; se muestran los últimos datos cargados.</span>
        <button type="button" onClick={onRetry}>Reintentar</button>
      </div>
    );
  }
  return (
    <motion.section className="card state-card" role="alert" {...reveal(springTransition)}>
      <span className="state-icon error" aria-hidden="true">
        <Icon name="warning" className="ic" />
      </span>
      <h2>No pudimos cargar los datos</h2>
      <p>El servidor no respondió ({message}). Revisa la conexión e intenta de nuevo.</p>
      <button type="button" className="btn btn-dim" onClick={onRetry}>Reintentar</button>
    </motion.section>
  );
}

export function InlineError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="stale-note" role="alert">
      <span>{message}</span>
      <button type="button" onClick={onRetry}>Reintentar</button>
    </div>
  );
}

export function SetupSteps({ steps, onAction }: { steps: Array<{ etiqueta: string; hecho: boolean }>; onAction: () => void }) {
  const next = steps.findIndex(step => !step.hecho);
  return (
    <motion.section className="card state-card" {...reveal(springTransition)}>
      <h2>Configura el fondo en {steps.length} pasos</h2>
      <ol className="setup-steps">
        {steps.map((step, index) => (
          <li key={step.etiqueta} className={step.hecho ? 'done' : index === next ? 'next' : ''}>
            <span className="setup-dot" aria-hidden="true">
              {step.hecho ? <Icon name="check" className="ic" strokeWidth={2.4} /> : index + 1}
            </span>
            <span>{step.etiqueta}{step.hecho && <span className="sr-only"> (hecho)</span>}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="btn btn-green" onClick={onAction}>Continuar en Admin</button>
    </motion.section>
  );
}

export function EmptyState({ title, text }: { title: string; text?: string }) {
  return (
    <div className="empty">
      <div className="empty-title">{title}</div>
      {text && <p className="empty-text">{text}</p>}
    </div>
  );
}
