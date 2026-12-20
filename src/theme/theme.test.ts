import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, currentTheme, withAlpha } from './theme';

describe('withAlpha', () => {
  it('converts hex tokens to rgba for canvas gradients', () => {
    expect(withAlpha('#8fd0e0', 0.3)).toBe('rgba(143, 208, 224, 0.3)');
  });

  it('keeps the extreme alphas', () => {
    expect(withAlpha('#8fd0e0', 0)).toBe('rgba(143, 208, 224, 0)');
    expect(withAlpha('#8fd0e0', 1)).toBe('rgba(143, 208, 224, 1)');
  });

  it('leaves non-hex colors and 3-digit shorthand untouched', () => {
    expect(withAlpha('rgba(1, 2, 3, 0.5)', 0.1)).toBe('rgba(1, 2, 3, 0.5)');
    expect(withAlpha('#fff', 0.5)).toBe('#fff');
  });
});

describe('applyTheme and currentTheme', () => {
  let store: Map<string, string>;
  let meta: { content: string };
  let dispatched: string[];
  const root = { dataset: {} as Record<string, string> };

  beforeEach(() => {
    store = new Map();
    meta = { content: '' };
    dispatched = [];
    root.dataset = {};
    vi.stubGlobal('localStorage', { setItem: (key: string, value: string) => store.set(key, value) });
    vi.stubGlobal('document', {
      documentElement: root,
      querySelector: () => ({ setAttribute: (_: string, value: string) => { meta.content = value; } }),
    });
    vi.stubGlobal('window', { dispatchEvent: (event: Event) => dispatched.push(event.type) });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('dark is the default when nothing is set', () => {
    expect(currentTheme()).toBe('dark');
  });

  it('light sets data-theme, persists it and updates the browser color', () => {
    applyTheme('light');
    expect(root.dataset.theme).toBe('light');
    expect(currentTheme()).toBe('light');
    expect(store.get('fondi-theme')).toBe('light');
    expect(meta.content).toBe('#e7edea');
    expect(dispatched).toEqual(['fondi-theme']);
  });

  it('going back to dark removes data-theme and persists dark', () => {
    applyTheme('light');
    applyTheme('dark');
    expect(root.dataset.theme).toBeUndefined();
    expect(currentTheme()).toBe('dark');
    expect(store.get('fondi-theme')).toBe('dark');
    expect(meta.content).toBe('#12181c');
  });

  it('keeps working when localStorage throws', () => {
    vi.stubGlobal('localStorage', { setItem: () => { throw new Error('denied'); } });
    expect(() => applyTheme('light')).not.toThrow();
    expect(currentTheme()).toBe('light');
  });
});
