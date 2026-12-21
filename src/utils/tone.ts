import { isShownZero } from './format';

type Tone = 'pos' | 'neg' | 'zero';
type Formatter = (n: number) => string;

export const tone = (value: number, shownAs?: Formatter): Tone =>
  value === 0 || (shownAs && isShownZero(value, shownAs)) ? 'zero' : value > 0 ? 'pos' : 'neg';

export const toneColor = (value: number, colors: { pos: string; neg: string; muted: string }, shownAs?: Formatter) => {
  const current = tone(value, shownAs);
  return current === 'zero' ? colors.muted : colors[current];
};
