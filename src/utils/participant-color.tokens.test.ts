import { describe, expect, it } from 'vitest';
import tokens from '../styles/tokens.css?raw';
import { PARTICIPANT_COLOR_COUNT } from '../state/config';

describe('participant color tokens', () => {
  it('defines exactly the palette size the code wraps around', () => {
    const defined = [...tokens.matchAll(/--participant-(\d+):/g)].map(match => Number(match[1]));
    expect(defined).toEqual(Array.from({ length: PARTICIPANT_COLOR_COUNT }, (_, index) => index + 1));
  });
});
