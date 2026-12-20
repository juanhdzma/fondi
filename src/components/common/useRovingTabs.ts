import type { KeyboardEvent } from 'react';
import { nextTabIndex } from '../../utils/tabs';

type RovingKeyEvent = Pick<KeyboardEvent, 'key' | 'preventDefault'>;

export function rovingKeyDown<T extends string>(
  event: RovingKeyEvent,
  index: number,
  ids: readonly T[],
  select: (id: T) => void,
  domId: (id: T) => string,
  focus: (elementId: string) => void = elementId => document.getElementById(elementId)?.focus(),
) {
  const next = nextTabIndex(index, event.key, ids.length);
  if (next === null) return;
  event.preventDefault();
  select(ids[next]);
  focus(domId(ids[next]));
}

export function useRovingTabs<T extends string>(ids: readonly T[], select: (id: T) => void, domId: (id: T) => string) {
  const onKeyDown = (index: number) => (event: KeyboardEvent) => rovingKeyDown(event, index, ids, select, domId);
  const tabProps = (id: T, index: number, selected: boolean, panelId: string) => ({
    id: domId(id),
    role: 'tab' as const,
    'aria-controls': panelId,
    'aria-selected': selected,
    tabIndex: selected ? 0 : -1,
    onKeyDown: onKeyDown(index),
  });
  return { onKeyDown, tabProps };
}
