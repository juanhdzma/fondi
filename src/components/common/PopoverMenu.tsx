import { useId } from 'react';
import { Icon } from './Icon';
import { useOptionMenu } from './useOptionMenu';

export type PopoverOption = { value: string; label: string };

type Props = {
  options: PopoverOption[];
  value: string;
  shown: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  menuLabel?: string;
  labelledBy?: string;
  align: 'start' | 'end';
  minWidth: number;
  disabled?: boolean;
  className?: string;
};

export function PopoverMenu({ options, value, shown, onChange, ariaLabel, menuLabel = ariaLabel, labelledBy, align, minWidth, disabled, className }: Props) {
  const id = useId();
  const valueId = useId();
  const { triggerRef, menuRef, onToggle, onKeyDown, close } = useOptionMenu();

  const positionMenu = () => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, minWidth), window.innerWidth - 24);
    const left = align === 'end' ? Math.max(12, rect.right - width) : rect.left;
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.min(left, window.innerWidth - width - 12)}px`;
    menu.style.top = `${rect.bottom + 6}px`;
  };

  const select = (next: string) => {
    onChange(next);
    close();
  };

  return (
    <div className={className ? `option-menu ${className}` : 'option-menu'}>
      <button
        ref={triggerRef}
        className="option-menu-trigger"
        type="button"
        popoverTarget={id}
        aria-haspopup="true"
        onClick={positionMenu}
        aria-label={labelledBy ? undefined : `${ariaLabel}: ${shown}`}
        aria-labelledby={labelledBy ? `${labelledBy} ${valueId}` : undefined}
        disabled={disabled}
      >
        <span id={valueId}>{shown}</span>
        <Icon name="chevronDown" />
      </button>
      <div ref={menuRef} className="option-menu-list" id={id} popover="auto" role="radiogroup" aria-label={menuLabel} onToggle={onToggle} onKeyDown={onKeyDown}>
        {options.map(option => (
          <button key={option.value} type="button" role="radio" aria-checked={option.value === value} onClick={() => select(option.value)}>
            <span>{option.label}</span>
            {option.value === value && <Icon name="check" strokeWidth={2.2} />}
          </button>
        ))}
      </div>
    </div>
  );
}
