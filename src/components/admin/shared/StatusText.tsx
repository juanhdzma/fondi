import { AnimatePresence, motion } from 'motion/react';
import { quickTransition, revealWithExit } from '../../../theme/motion';
import type { Status } from './types';

export function StatusText({ status }: { status?: Status }) {
  return (
    <span className="status-region" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        {status?.message && (
          <motion.span
            key={`${status.tone}-${status.message}`}
            className={`form-status${status.tone ? ` ${status.tone}` : ''}`}
            role={status.tone === 'err' ? 'alert' : undefined}
            {...revealWithExit(quickTransition)}
          >
            {status.message}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
