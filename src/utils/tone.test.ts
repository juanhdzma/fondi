import { describe, expect, it } from 'vitest';
import { tone } from './tone';

describe('tone', () => {
  it('classifies by sign', () => {
    expect(tone(0.01)).toBe('pos');
    expect(tone(-0.01)).toBe('neg');
    expect(tone(0)).toBe('zero');
    expect(tone(-0)).toBe('zero');
  });
});
