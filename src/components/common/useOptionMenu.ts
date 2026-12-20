import { useRef, type KeyboardEvent } from 'react';
import { nextTabIndex } from '../../utils/tabs';

export function useOptionMenu() {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const options = () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="radio"]') ?? []);

  const onToggle = (event: { newState: string }) => {
    if (event.newState !== 'open') return;
    const items = options();
    (items.find(item => item.getAttribute('aria-checked') === 'true') ?? items[0])?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = options();
    const next = nextTabIndex(items.indexOf(document.activeElement as HTMLButtonElement), event.key, items.length);
    if (next === null) return;
    event.preventDefault();
    items[next].focus();
  };

  const close = () => {
    menuRef.current?.hidePopover();
    triggerRef.current?.focus();
  };

  return { triggerRef, menuRef, onToggle, onKeyDown, close };
}
