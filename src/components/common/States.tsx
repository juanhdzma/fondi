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

export function SetupSteps({ steps, onAction }: { steps: Array<{ label: string; done: boolean }>; onAction: () => void }) {
  const next = steps.findIndex(step => !step.done);
  return (
    <motion.section className="card state-card" {...reveal(springTransition)}>
      <h2>Configura el fondo en 3 pasos</h2>
      <ol className="setup-steps">
        {steps.map((step, index) => (
          <li key={step.label} className={step.done ? 'done' : index === next ? 'next' : ''}>
            <span className="setup-dot" aria-hidden="true">
              {step.done ? <Icon name="check" className="ic" strokeWidth={2.4} /> : index + 1}
            </span>
            <span>{step.label}{step.done && <span className="sr-only"> (hecho)</span>}</span>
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
