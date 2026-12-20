import type { MovementType } from '../../../state/state';
import type { ConversionMode } from '../shared/types';

export function buildMovementPayload({ fecha, person, type, amountUsd, conversionMode, amountCop, manualRate, fundAfter, trm, totalWithdrawal }: {
  fecha: string | undefined;
  person: string;
  type: MovementType;
  amountUsd: number;
  conversionMode: ConversionMode;
  amountCop: number;
  manualRate: number;
  fundAfter: number;
  trm: number | null;
  totalWithdrawal: boolean;
}) {
  const conversion = conversionMode === 'cop' ? { monto_cop: amountCop } : { trm_dia: manualRate };
  return {
    ...(fecha && { fecha }),
    persona: person,
    tipo: type,
    monto: amountUsd,
    ...(type === 'aporte' && conversion),
    fondo: { valor_total: fundAfter, trm },
    retiro_total: totalWithdrawal,
  };
}

export function missingAmount({ isContribution, amountUsd, conversionMode, amountCop, manualRate, fundAfter }: {
  isContribution: boolean;
  amountUsd: number;
  conversionMode: ConversionMode;
  amountCop: number;
  manualRate: number;
  fundAfter: string;
}) {
  if (!amountUsd) return 'Ingresa el monto en USD';
  if (isContribution && conversionMode === 'cop' && !amountCop) return 'Ingresa el monto en COP';
  if (isContribution && conversionMode === 'trm' && !manualRate) return 'Ingresa la TRM aplicada';
  if (!fundAfter) return 'Ingresa el valor del fondo después';
  return '';
}
