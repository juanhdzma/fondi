import { describe, expect, it } from 'vitest';
import { nextTabIndex } from './tabs';

describe('nextTabIndex', () => {
  it('ArrowRight moves forward and wraps to the first tab', () => {
    expect(nextTabIndex(0, 'ArrowRight', 3)).toBe(1);
    expect(nextTabIndex(2, 'ArrowRight', 3)).toBe(0);
  });

  it('ArrowLeft moves back and wraps to the last tab', () => {
    expect(nextTabIndex(1, 'ArrowLeft', 3)).toBe(0);
    expect(nextTabIndex(0, 'ArrowLeft', 3)).toBe(2);
  });

  it('ArrowDown behaves like ArrowRight and ArrowUp like ArrowLeft', () => {
    expect(nextTabIndex(1, 'ArrowDown', 3)).toBe(2);
    expect(nextTabIndex(1, 'ArrowUp', 3)).toBe(0);
  });

  it('Home and End jump to the ends', () => {
    expect(nextTabIndex(2, 'Home', 3)).toBe(0);
    expect(nextTabIndex(0, 'End', 3)).toBe(2);
  });

  it('other keys are ignored', () => {
    expect(nextTabIndex(1, 'Enter', 3)).toBeNull();
    expect(nextTabIndex(1, 'a', 3)).toBeNull();
  });
});
