import { tone } from './tone';

const VERBS = {
  past: { pos: 'ganó', neg: 'perdió' },
  running: { pos: 'iba ganando', neg: 'iba perdiendo' },
} as const;

export const wholeGain = (value: number) => Math.round(value);

export function gainPhrase(gain: number, formatAbs: (value: number) => string, tense: keyof typeof VERBS = 'past') {
  const direction = tone(gain);
  if (direction === 'zero') return 'no ganó ni perdió';
  return `${VERBS[tense][direction]} ${formatAbs(Math.abs(gain))}`;
}
