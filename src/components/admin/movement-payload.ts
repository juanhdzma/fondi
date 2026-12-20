import { calcularCuotas, excedeSaldo } from '../../domain/cuotas.js';
import { fmtN } from '../../utils/format.js';
import type { MovementType } from '../../state/state.js';
import type { ConversionMode } from './types';

type Exchange = { amountCOP: number; exchangeRate: number };

export function buildMovementPayload({ fecha, person, type, amountUsd, exchange, fundAfter, trm, totalWithdrawal }: {
  fecha: string;
  person: string;
  type: MovementType;
  amountUsd: number;
  exchange: Exchange;
  fundAfter: number;
  trm: number | null;
  totalWithdrawal: boolean;
}) {
  return {
    fecha,
    persona: person,
    tipo: type,
    monto: amountUsd,
    ...(type === 'aporte' && { monto_cop: exchange.amountCOP, trm_dia: exchange.exchangeRate }),
    fondo: { valor_total: fundAfter, trm },
    retiro_total: totalWithdrawal,
  };
}

export const insufficientSharesMessage = (person: string, available: number, requested: number) =>
  `${person} tiene ${available.toFixed(4)} cuotas y el retiro pide ${requested.toFixed(4)}`;

export function movementAmountsError({ type, amountUsd, exchange, conversionMode, fundAfter, totalAfter, totalWithdrawal, person, personShares, sharesOutstanding }: {
  type: MovementType;
  amountUsd: number;
  exchange: Exchange;
  conversionMode: ConversionMode;
  fundAfter: string;
  totalAfter: number;
  totalWithdrawal: boolean;
  person: string;
  personShares: number;
  sharesOutstanding: number;
}) {
  if (!amountUsd || amountUsd <= 0) return 'Ingresa el monto en USD';
  if (type === 'aporte' && !exchange.amountCOP) return conversionMode === 'trm' ? 'Ingresa la TRM aplicada' : 'Ingresa el monto en COP';
  if (!fundAfter || totalAfter < 0) return 'Ingresa el valor del fondo después';
  if (totalWithdrawal) return '';
  const { cuotas } = calcularCuotas({ tipo: type, monto: amountUsd, valorFondo: totalAfter, cuotasActuales: sharesOutstanding, cuotasRetiroTotal: null });
  if (excedeSaldo({ cuotas, cuotasDisponibles: personShares })) return insufficientSharesMessage(person, personShares, -cuotas);
  return '';
}

export function withdrawAllPrefill(participantBalance: number, fundValue: number) {
  return { usd: fmtN(participantBalance), fundAfter: fmtN(Math.max(0, fundValue - participantBalance)) };
}
