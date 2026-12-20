import { useState } from 'react';
import { fetchFundPreview, postFondo } from '../../api/backend.js';
import { S, type FundPreview } from '../../state/state.js';
import { parseMoneyValue } from '../../utils/money-input.js';
import { currentTrm, localNow, pickedDateTime } from './now';
import type { DateMode } from './types';
import type { AdminActions } from './useAdminActions';
import { usePreview } from './usePreview';

export function useFundForm(actions: AdminActions, adminKey: string) {
  const { status, mutate } = actions;
  const initialNow = useState(localNow)[0];
  const [value, setValue] = useState('');
  const [dateMode, setDateMode] = useState<DateMode>('now');
  const [date, setDate] = useState(initialNow.day);
  const [time, setTime] = useState(initialNow.time);

  const totalValue = parseMoneyValue(value);
  const hasHistory = Boolean(S.fondo.ultima);
  const preview = usePreview<{ valor_total: number }, FundPreview>(totalValue > 0 ? { valor_total: totalValue } : null, fetchFundPreview);

  const submit = async () => {
    const fecha = pickedDateTime(dateMode, date, time);
    if (!totalValue || totalValue <= 0) return status('fund', 'Valor inválido', 'err');
    if (!fecha) return status('fund', 'Selecciona una fecha', 'err');
    await mutate('fund', 'Guardando...', () => postFondo({ fecha, valor_total: totalValue, trm: currentTrm() }, adminKey), () => setValue(''));
  };

  return { value, setValue, dateMode, setDateMode, date, setDate, time, setTime, totalValue, preview, hasHistory, submit };
}

export type FundFormState = ReturnType<typeof useFundForm>;
