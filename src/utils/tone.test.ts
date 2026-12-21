import { describe, expect, it } from 'vitest';
import { fmt0, fmtPct } from './format';
import { tone, toneColor } from './tone';

describe('tone', () => {
  it('classifies by sign', () => {
    expect(tone(0.01)).toBe('pos');
    expect(tone(-0.01)).toBe('neg');
    expect(tone(0)).toBe('zero');
    expect(tone(-0)).toBe('zero');
  });

  it('is zero when the printed value is zero, so a tile never shows a red "+US$ 0"', () => {
    expect(tone(-0.3, fmt0)).toBe('zero');
    expect(tone(0.004, fmtPct)).toBe('zero');
    expect(tone(-0.6, fmt0)).toBe('neg');
    expect(tone(0.006, fmtPct)).toBe('pos');
  });
});

describe('toneColor', () => {
  const colors = { pos: '#0a0', neg: '#a00', muted: '#888' };

  it('paints gains green, losses red and zero muted', () => {
    expect(toneColor(5, colors)).toBe('#0a0');
    expect(toneColor(-5, colors)).toBe('#a00');
    expect(toneColor(0, colors)).toBe('#888');
    expect(toneColor(-0.3, colors, fmt0)).toBe('#888');
  });
});
