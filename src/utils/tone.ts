export type Tone = 'pos' | 'neg' | 'zero';

export const tone = (value: number): Tone => value > 0 ? 'pos' : value < 0 ? 'neg' : 'zero';
