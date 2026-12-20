import { S } from '../state/state.js';

export function trmDeviation(rate: number, reference: number | null) {
  return reference && rate ? Math.abs(rate - reference) / reference : 0;
}

export function exceedsTrmWarning(deviation: number) {
  return deviation > S.meta.trm_desviacion_aviso;
}
