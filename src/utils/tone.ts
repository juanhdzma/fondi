export type Tone = 'pos' | 'neg' | 'zero';

export const tone = (value: number): Tone => value > 0 ? 'pos' : value < 0 ? 'neg' : 'zero';

export const toneColor = (value: number, colors: { pos: string; neg: string; muted: string }) => {
  const current = tone(value);
  return current === 'zero' ? colors.muted : colors[current];
};
