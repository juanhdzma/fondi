import { useEffect, useRef, useState } from 'react';
import { currentTrm, fetchConversionPreview, fetchMovementPreview, postMovimiento } from '../../../api/backend';
import { S, type ConversionPreview, type MovementPreview } from '../../../state/state';
import { errorMessage } from '../../../utils/error-message';
import { fmtDateShort } from '../../../utils/dates';
import { fmtN } from '../../../utils/format';
import { movementTypeInfo } from '../../../utils/movement-types';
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
  const [typeChoice, setTypeChoice] = useState<string | null>(null);
  const [withdrawAll, setWithdrawAll] = useState(false);
  const [person, setPerson] = useState('');
  const [usd, setUsd] = useState('');
  const [cop, setCop] = useState('');
  const [exchangeRate, setExchangeRate] = useState('');
  const [conversionMode, setConversionMode] = useState<ConversionMode>('cop');
  const [fundAfter, setFundAfter] = useState('');
  const prefilled = useRef<{ monto: number; valor_total_despues: number } | null>(null);

  const eligible = S.participantes.filter(participant => participant.elegible);
  const selected = eligible.find(participant => participant.nombre === person) ?? eligible[0];
  const selectedPerson = selected?.nombre ?? '';
  const type = typeChoice ?? S.meta.tipo_defecto;
  const typeInfo = movementTypeInfo(type);
  const needsConversion = typeInfo?.requiere_conversion ?? false;
  const totalWithdrawal = Boolean(typeInfo?.permite_retiro_total) && withdrawAll && Boolean(selected?.retiro_total);
  const amountUsd = parseMoneyValue(usd);
  const amountCop = parseMoneyValue(cop);
  const manualRate = parseMoneyValue(exchangeRate);
  const totalAfter = parseMoneyValue(fundAfter);
  const todayTrm = currentTrm();

  const typedConversion = conversionMode === 'cop' ? { monto_cop: amountCop } : { trm_dia: manualRate };
  const conversionInput = needsConversion && amountUsd > 0 && (conversionMode === 'cop' ? amountCop > 0 : manualRate > 0)
    ? { monto: amountUsd, ...typedConversion, ...(todayTrm && { trm: todayTrm }) }
    : null;
  const conversion = usePreview<NonNullable<typeof conversionInput>, ConversionPreview>(conversionInput, fetchConversionPreview);
  const previewInput = selectedPerson && amountUsd > 0 && (fundAfter || totalWithdrawal)
    ? { persona: selectedPerson, tipo: type, monto: amountUsd, valor_total: totalAfter, retiro_total: totalWithdrawal, ...(conversionInput && typedConversion), ...(todayTrm && { trm: todayTrm }), ...(pick.fecha && { fecha: pick.fecha }) }
    : null;
  const preview = usePreview<NonNullable<typeof previewInput>, MovementPreview>(previewInput, fetchMovementPreview);
  const sharePreview = preview.data;
  const shareChange = sharePreview && { antes: sharePreview.participacion_antes_pct, despues: sharePreview.participacion_despues_pct };
  const whenLabel = pick.mode === 'now' ? 'Ahora' : pick.date ? `${fmtDateShort(pick.date)} ${pick.date.slice(0, 4)}, ${pick.time || '00:00'}` : '—';

  useEffect(() => {
    clearError('movement');
  }, [usd, cop, exchangeRate, fundAfter, type, person, conversionMode, withdrawAll]);

  const amountsError = () => missingAmount({ needsConversion, amountUsd, conversionMode, amountCop, manualRate, fundAfter });

  const staleTotalWithdrawal = () => {
    const current = selected?.retiro_total;
    const before = prefilled.current;
    if (!withdrawAll || !before || (current && current.monto === before.monto && current.valor_total_despues === before.valor_total_despues)) return false;
    clearWithdrawAll();
    const message = `Las cuotas de ${selectedPerson} cambiaron desde que elegiste Retirar todo; elígelo de nuevo`;
    setTimeout(() => status('movement', message, 'err'));
    return true;
  };

  const goToStep = async (next: number) => {
    if (next >= 3 && staleTotalWithdrawal()) return setStep(2);
    if (next >= 2 && !selectedPerson) return status('movement', 'Elige un participante', 'err');
    if (next >= 3) {
      const error = amountsError();
      if (error || !previewInput) return status('movement', error || 'Completa los montos', 'err');
      try {
        const [movement, converted] = await Promise.all([
          fetchMovementPreview(previewInput),
          conversionInput ? fetchConversionPreview(conversionInput) : Promise.resolve(null),
        ]);
        preview.set(movement);
        if (converted) conversion.set(converted);
      } catch (failure) {
        if (pick.mode !== 'custom') return status('movement', errorMessage(failure), 'err');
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
    if (staleTotalWithdrawal()) return setStep(2);
    const error = amountsError();
    if (error) return status('movement', error, 'err');
    if (pick.error) return status('movement', pick.error, 'err');

    const payload = buildMovementPayload({ fecha: pick.fecha, person: selectedPerson, type, needsConversion, amountUsd, conversionMode, amountCop, manualRate, fundAfter: totalAfter, trm: todayTrm, totalWithdrawal });
    await mutate('movement', SAVING, () => postMovimiento(payload, adminKey), () => {
      setUsd('');
      setWithdrawAll(false);
      setCop('');
      setExchangeRate('');
      setFundAfter('');
      pick.reset();
      setStep(1);
    });
  };

  const clearWithdrawAll = () => {
    prefilled.current = null;
    if (!withdrawAll) return;
    setWithdrawAll(false);
    setUsd('');
    setFundAfter('');
  };

  const selectPerson = (name: string) => {
    if (name !== selectedPerson) clearWithdrawAll();
    setPerson(name);
  };

  const selectType = (next: string) => {
    if (next !== type) clearWithdrawAll();
    setTypeChoice(next);
  };

  const chooseWithdrawMode = (mode: 'partial' | 'all') => {
    if (mode === 'partial') return clearWithdrawAll();
    setWithdrawAll(true);
    if (!selected?.retiro_total) return;
    prefilled.current = selected.retiro_total;
    setUsd(fmtN(selected.retiro_total.monto));
    setFundAfter(fmtN(selected.retiro_total.valor_total_despues));
  };

  return {
    step, type, typeInfo, needsConversion, selectType, withdrawAll, selectPerson, usd, setUsd, cop, setCop, exchangeRate, setExchangeRate,
    conversionMode, setConversionMode, fundAfter, setFundAfter, pick, eligible, selectedPerson,
    participantBalance: selected?.valor_actual ?? 0, canWithdrawAll: Boolean(selected?.retiro_total),
    totalWithdrawal, amountUsd, todayTrm, conversion: conversion.data, conversionError: conversion.error, totalAfter, sharePreview,
    previewError: preview.error, shareChange, whenLabel,
    goToStep, backToStep, submit, chooseWithdrawMode,
  };
}

export type MovementFormState = ReturnType<typeof useMovementForm>;
