import { describe, expect, it, vi } from 'vitest';
import { rovingKeyDown } from './useRovingTabs';

const ids = ['a', 'b', 'c'] as const;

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
