import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { springTransition } from '../../theme/motion';

const VARIANTS = {
  segmented: { container: 'segmented', button: 'segmented-btn', active: 'sel' },
  tipo: { container: 'tipo-toggle', button: 'tipo-btn', active: 'sel' },
  pills: { container: 'range-pills', button: 'range-pill', active: 'active' },
} as const;

export type SegmentedOption<T extends string> = {
  value: T;
  label: ReactNode;
  ariaLabel?: string;
  className?: string;
  extra?: ReactNode;
};

type SegmentedProps<T extends string> = {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  layoutId: string;
  ariaLabel?: string;
  labelledBy?: string;
  variant?: keyof typeof VARIANTS;
  className?: string;
};

export function Segmented<T extends string>({ options, value, onChange, layoutId, ariaLabel, labelledBy, variant = 'segmented', className }: SegmentedProps<T>) {
  const classes = VARIANTS[variant];
  return (
    <div className={className ? `${classes.container} ${className}` : classes.container} role="group" aria-label={ariaLabel} aria-labelledby={labelledBy}>
      {options.map(option => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={`${classes.button}${option.className ? ` ${option.className}` : ''}${selected ? ` ${classes.active}` : ''}`}
            aria-pressed={selected}
            aria-label={option.ariaLabel}
            onClick={() => onChange(option.value)}
          >
            {selected && <motion.span className="control-selection" layoutId={layoutId} transition={springTransition} />}
            <span className="control-label">{option.label}</span>
            {option.extra}
          </button>
        );
      })}
    </div>
  );
}
