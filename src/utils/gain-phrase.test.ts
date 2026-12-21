import { describe, expect, it } from 'vitest';
import { gainPhrase } from './gain-phrase';

const money = (value: number) => `US$ ${value}`;

describe('gainPhrase', () => {
  it('says there was no movement when the gain is exactly 0', () => {
    expect(gainPhrase(0, money)).toBe('no ganó ni perdió');
    expect(gainPhrase(0, money, 'running')).toBe('no ganó ni perdió');
    expect(gainPhrase(-0, money)).toBe('no ganó ni perdió');
    expect(gainPhrase(0.4, value => `US$ ${value.toFixed(0)}`)).toBe('no ganó ni perdió');
  });

  it('names the direction and the absolute amount', () => {
    expect(gainPhrase(120, money)).toBe('ganó US$ 120');
    expect(gainPhrase(-45, money)).toBe('perdió US$ 45');
    expect(gainPhrase(2.6, value => `US$ ${value.toFixed(2)}`)).toBe('ganó US$ 2.60');
  });

  it('uses the running tense while hovering a past point', () => {
    expect(gainPhrase(120, money, 'running')).toBe('iba ganando US$ 120');
    expect(gainPhrase(-45, money, 'running')).toBe('iba perdiendo US$ 45');
  });
});
