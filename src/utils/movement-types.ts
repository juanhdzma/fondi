import type { MovementType } from '../state/state.js';

const FORM_LABELS: Record<MovementType, string> = { aporte: 'Aporte', retiro: 'Retiro' };
const FILTER_LABELS: Record<MovementType, string> = { aporte: 'Aportes', retiro: 'Retiros' };

export const typeFormOptions = (tipos: readonly MovementType[]) =>
  tipos.map(value => ({ value, label: FORM_LABELS[value], className: value }));

export const typeFilterOptions = (tipos: readonly MovementType[]) =>
  [{ value: 'all', label: 'Todos' }, ...tipos.map(value => ({ value, label: FILTER_LABELS[value] }))];
