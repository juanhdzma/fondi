export type StatusTone = '' | 'ok' | 'err';
export type Status = { message: string; tone: StatusTone };
export type AdminSection = 'movement' | 'fund' | 'participants' | 'import' | 'auth';
export type DateMode = 'now' | 'custom';
export type ConversionMode = 'cop' | 'trm';

export const SAVING = 'Guardando...';
