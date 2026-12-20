export type Tone = '' | 'ok' | 'err';
export type Status = { message: string; tone: Tone };
export type AdminSection = 'movement' | 'fund' | 'participants' | 'import' | 'auth';
export type Saved = { message: string };
export type DateMode = 'now' | 'custom';
export type ConversionMode = 'cop' | 'trm';
