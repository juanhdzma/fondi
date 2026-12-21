import { useEffect, useRef, useState } from 'react';
import { currentTrm, fetchFundPreview, postFondo } from '../../../api/backend';
import type { FundPreview } from '../../../state/state';
import { errorMessage } from '../../../utils/error-message';
import { parseMoneyValue } from '../../../utils/money-input';
import { SAVING } from '../shared/types';
import type { AdminActions } from '../shared/useAdminActions';
import { useDateTimePick } from '../shared/useDateTimePick';
import { usePreview } from '../shared/usePreview';

export function useFundForm(actions: AdminActions, adminKey: string) {
  const { status, clearError, mutate } = actions;
  const pick = useDateTimePick();
  const [value, setValue] = useState('');

  const totalValue = parseMoneyValue(value);
  const preview = usePreview<{ valor_total: number }, FundPreview>(value ? { valor_total: totalValue } : null, fetchFundPreview);

  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    clearError('fund');
  }, [value]);

  const asking = useRef(false);

  const request = async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      await ask();
    } finally {
      asking.current = false;
    }
  };

  const ask = async () => {
    if (!value) return status('fund', 'Ingresa el valor del fondo', 'err');
    if (pick.error) return status('fund', pick.error, 'err');
    try {
      const current = await fetchFundPreview({ valor_total: totalValue });
      preview.set(current);
      if (current.aviso) return setConfirming(true);
    } catch (failure) {
      return status('fund', errorMessage(failure), 'err');
    }
    return submit();
  };

  const submit = async () => {
    setConfirming(false);
    const payload = { ...(pick.fecha && { fecha: pick.fecha }), valor_total: totalValue, trm: currentTrm() };
    await mutate('fund', SAVING, () => postFondo(payload, adminKey), () => {
      setValue('');
      pick.reset();
    });
  };

  return { value, setValue, pick, totalValue, preview, confirming, setConfirming, request, submit };
}

export type FundFormState = ReturnType<typeof useFundForm>;
