import { describe, expect, it, vi } from 'vitest';
import { rovingKeyDown, useRovingTabs } from './useRovingTabs';

const ids = ['a', 'b', 'c'] as const;

const useRovingTabsFor = () => useRovingTabs(ids, vi.fn(), id => `tab-${id}`);

function press(index: number, key: string) {
  const select = vi.fn();
  const focus = vi.fn();
  const preventDefault = vi.fn();
  rovingKeyDown({ key, preventDefault }, index, ids, select, id => `tab-${id}`, focus);
  return { select, focus, preventDefault };
}

describe('rovingKeyDown', () => {
  it('selects and focuses the next tab, wrapping around', () => {
    const { select, focus, preventDefault } = press(2, 'ArrowRight');
    expect(select).toHaveBeenCalledWith('a');
    expect(focus).toHaveBeenCalledWith('tab-a');
    expect(preventDefault).toHaveBeenCalled();
  });

  it('jumps to the ends with Home and End', () => {
    expect(press(1, 'Home').select).toHaveBeenCalledWith('a');
    expect(press(1, 'End').select).toHaveBeenCalledWith('c');
  });

  it('ignores other keys without blocking them', () => {
    const { select, focus, preventDefault } = press(0, 'Tab');
    expect(select).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });
});

describe('tabProps', () => {
  it('describes the tab for assistive technology and keeps only the selected one in the tab order', () => {
    const { tabProps } = useRovingTabsFor();
    const selected = tabProps('b', 1, true, 'panel');
    const other = tabProps('a', 0, false, 'panel');
    expect(selected).toMatchObject({ id: 'tab-b', role: 'tab', 'aria-controls': 'panel', 'aria-selected': true, tabIndex: 0 });
    expect(other).toMatchObject({ 'aria-selected': false, tabIndex: -1 });
  });
});
