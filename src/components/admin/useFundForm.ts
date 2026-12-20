import { useState } from 'react';
import { cuotasCirc, latest, precioCuota } from '../../domain/computed.js';
import { postFondo } from '../../api/backend.js';
import { parseMoneyValue } from '../../utils/money-input.js';
import { currentTrm, localNow, pickedDateTime } from './now';
import type { DateMode } from './types';
import type { AdminActions } from './useAdminActions';

export function useFundForm(actions: AdminActions, adminKey: string) {
  const { status, mutate } = actions;
  const initialNow = useState(localNow)[0];
  const [value, setValue] = useState('');
  const [dateMode, setDateMode] = useState<DateMode>('now');
  const [date, setDate] = useState(initialNow.day);
  const [time, setTime] = useState(initialNow.time);

  const totalValue = parseMoneyValue(value);
  const valuationQuota = totalValue && cuotasCirc() ? totalValue / cuotasCirc() : 0;
  const hasHistory = Boolean(latest());

  const submit = async () => {
    const fecha = pickedDateTime(dateMode, date, time);
    if (!totalValue || totalValue <= 0) return status('fund', 'Valor inválido', 'err');
    if (!fecha) return status('fund', 'Selecciona una fecha', 'err');
    await mutate('fund', 'Guardando...', () => postFondo({ fecha, valor_total: totalValue, trm: currentTrm() }, adminKey), () => setValue(''));
  };

  return { value, setValue, dateMode, setDateMode, date, setDate, time, setTime, totalValue, valuationQuota, currentQuota: precioCuota(), hasHistory, submit };
}

export type FundFormState = ReturnType<typeof useFundForm>;
