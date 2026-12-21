import { describe, expect, it } from 'vitest';
import { tone, toneColor } from './tone';

describe('tone', () => {
  it('classifies by sign', () => {
    expect(tone(0.01)).toBe('pos');
    expect(tone(-0.01)).toBe('neg');
    expect(tone(0)).toBe('zero');
    expect(tone(-0)).toBe('zero');
  });
});

describe('toneColor', () => {
  const colors = { pos: '#0a0', neg: '#a00', muted: '#888' };

  it('paints gains green, losses red and zero muted', () => {
    expect(toneColor(5, colors)).toBe('#0a0');
    expect(toneColor(-5, colors)).toBe('#a00');
    expect(toneColor(0, colors)).toBe('#888');
  });
});
