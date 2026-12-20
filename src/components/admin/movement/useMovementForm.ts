import { useEffect, useState } from 'react';
import { currentTrm, fetchConversionPreview, fetchMovementPreview, postMovimiento } from '../../../api/backend';
import { S, type ConversionPreview, type MovementPreview } from '../../../state/state';
import { errorMessage } from '../../../utils/error-message';
import { fmtDateShort } from '../../../utils/dates';
import { fmtN } from '../../../utils/format';
import { parseMoneyValue } from '../../../utils/money-input';
import { buildMovementPayload, missingAmount } from './movement-payload';
import { SAVING, type ConversionMode } from '../shared/types';
import type { AdminActions } from '../shared/useAdminActions';
import { usePreview } from '../shared/usePreview';
import { useDateTimePick } from '../shared/useDateTimePick';

export function useMovementForm(actions: AdminActions, adminKey: string) {
  const { status, clearError, mutate } = actions;
  const pick = useDateTimePick();
  const [step, setStep] = useState(1);
  const [type, setType] = useState('aporte');
  const [withdrawAll, setWithdrawAll] = useState(false);
  const [person, setPerson] = useState('');
  const [usd, setUsd] = useState('');
  const [cop, setCop] = useState('');
  const [exchangeRate, setExchangeRate] = useState('');
  const [conversionMode, setConversionMode] = useState<ConversionMode>('cop');
  const [fundAfter, setFundAfter] = useState('');

  const eligible = S.participantes.filter(participant => participant.elegible);
  const selected = eligible.find(participant => participant.nombre === person) ?? eligible[0];
  const selectedPerson = selected?.nombre ?? '';
  const isContribution = type === 'aporte';
  const totalWithdrawal = type === 'retiro' && withdrawAll && Boolean(selected?.retiro_total);
  const amountUsd = parseMoneyValue(usd);
  const amountCop = parseMoneyValue(cop);
  const manualRate = parseMoneyValue(exchangeRate);
  const totalAfter = parseMoneyValue(fundAfter);
  const todayTrm = currentTrm();

  const conversionInput = isContribution && amountUsd > 0 && (conversionMode === 'cop' ? amountCop > 0 : manualRate > 0)
    ? { monto: amountUsd, ...(conversionMode === 'cop' ? { monto_cop: amountCop } : { trm_dia: manualRate }), ...(todayTrm && { trm: todayTrm }) }
    : null;
  const conversion = usePreview<NonNullable<typeof conversionInput>, ConversionPreview>(conversionInput, fetchConversionPreview);
  const previewInput = selectedPerson && amountUsd > 0 && (fundAfter || totalWithdrawal)
    ? { persona: selectedPerson, tipo: type, monto: amountUsd, valor_total: totalAfter, retiro_total: totalWithdrawal }
    : null;
  const preview = usePreview<NonNullable<typeof previewInput>, MovementPreview>(previewInput, fetchMovementPreview);
  const sharePreview = preview.data;
  const shareChange = sharePreview && { antes: sharePreview.participacion_antes_pct, despues: sharePreview.participacion_despues_pct };
  const whenLabel = pick.mode === 'now' ? 'Ahora' : pick.date ? `${fmtDateShort(pick.date)} ${pick.date.slice(0, 4)}, ${pick.time || '00:00'}` : '—';

  useEffect(() => {
    clearError('movement');
  }, [usd, cop, exchangeRate, fundAfter, type, person, conversionMode, withdrawAll]);

  const amountsError = () => missingAmount({ isContribution, amountUsd, conversionMode, amountCop, manualRate, fundAfter });

  const goToStep = async (next: number) => {
    if (next >= 2 && !selectedPerson) return status('movement', 'Elige un participante', 'err');
    if (next >= 3) {
      const error = amountsError();
      if (error) return status('movement', error, 'err');
      try {
        const signal = new AbortController().signal;
        const [movement, converted] = await Promise.all([
          fetchMovementPreview(previewInput!, signal),
          conversionInput ? fetchConversionPreview(conversionInput, signal) : Promise.resolve(null),
        ]);
        preview.set(movement);
        if (converted) conversion.set(converted);
      } catch (failure) {
        return status('movement', errorMessage(failure), 'err');
      }
    }
    status('movement', '');
    setStep(next);
  };

  const backToStep = (next: number) => {
    status('movement', '');
    setStep(next);
  };

  const submit = async () => {
    const error = amountsError();
    if (error) return status('movement', error, 'err');
    if (pick.fecha === '') return status('movement', 'Selecciona una fecha', 'err');

    const payload = buildMovementPayload({ fecha: pick.fecha, person: selectedPerson, type, amountUsd, conversionMode, amountCop, manualRate, fundAfter: totalAfter, trm: todayTrm, totalWithdrawal });
    await mutate('movement', SAVING, () => postMovimiento(payload, adminKey), () => {
      setUsd('');
      setWithdrawAll(false);
      setCop('');
      setExchangeRate('');
      setFundAfter('');
      setStep(1);
    });
  };

  const chooseWithdrawMode = (mode: 'partial' | 'all') => {
    setWithdrawAll(mode === 'all');
    if (mode === 'partial' || !selected?.retiro_total) return;
    setUsd(fmtN(selected.retiro_total.monto));
    setFundAfter(fmtN(selected.retiro_total.valor_total_despues));
  };

  return {
    step, type, setType, withdrawAll, setPerson, usd, setUsd, cop, setCop, exchangeRate, setExchangeRate,
    conversionMode, setConversionMode, fundAfter, setFundAfter, pick, eligible, selectedPerson,
    participantBalance: selected?.valor_actual ?? 0, personShares: selected?.cuotas ?? 0, canWithdrawAll: Boolean(selected?.retiro_total),
    totalWithdrawal, amountUsd, todayTrm, conversion: conversion.data, conversionError: conversion.error, totalAfter, sharePreview,
    previewError: preview.error, orphanValue: sharePreview?.fondo_huerfano ? totalAfter : 0, shareChange, whenLabel,
    goToStep, backToStep, submit, chooseWithdrawMode,
  };
}

export type MovementFormState = ReturnType<typeof useMovementForm>;
