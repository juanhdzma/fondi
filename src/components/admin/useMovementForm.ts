import { useEffect, useState } from 'react';
import { cuotasCirc, latest, precioCuota } from '../../domain/computed.js';
import { calcularCuotas, participacion } from '../../domain/cuotas.js';
import { postMovimiento } from '../../api/backend.js';
import { S, type MovementType } from '../../state/state.js';
import { parseMoneyValue, resolveContributionExchange } from '../../utils/money-input.js';
import { fmtDateShort } from '../../utils/dates.js';
import { exceedsTrmWarning, trmDeviation } from '../../utils/trm-deviation';
import { currentTrm, localNow, pickedDateTime } from './now';
import { buildMovementPayload, movementAmountsError, withdrawAllPrefill } from './movement-payload';
import type { ConversionMode, DateMode } from './types';
import type { AdminActions } from './useAdminActions';


export function useMovementForm(actions: AdminActions, adminKey: string) {
  const { status, clearError, mutate } = actions;
  const initialNow = useState(localNow)[0];
  const [step, setStep] = useState(1);
  const [type, setType] = useState<MovementType>('aporte');
  const [withdrawAll, setWithdrawAll] = useState(false);
  const [person, setPerson] = useState('');
  const [usd, setUsd] = useState('');
  const [cop, setCop] = useState('');
  const [exchangeRate, setExchangeRate] = useState('');
  const [conversionMode, setConversionMode] = useState<ConversionMode>('cop');
  const [fundAfter, setFundAfter] = useState('');
  const [dateMode, setDateMode] = useState<DateMode>('now');
  const [date, setDate] = useState(initialNow.day);
  const [time, setTime] = useState(initialNow.time);

  const participants = S.participantes.filter(participant => participant.activo && !participant.oculto).map(participant => participant.nombre);
  const selectedPerson = participants.includes(person) ? person : participants[0] || '';
  const selectedData = S.participantes.find(participant => participant.nombre === selectedPerson);
  const participantBalance = selectedData?.valor_actual ?? 0;
  const personShares = selectedData?.cuotas ?? 0;
  const totalWithdrawal = type === 'retiro' && withdrawAll && personShares > 0;
  const amountUsd = parseMoneyValue(usd);
  const amountCop = parseMoneyValue(cop);
  const manualRate = parseMoneyValue(exchangeRate);
  const totalAfter = parseMoneyValue(fundAfter);
  const exchange = type === 'retiro'
    ? { amountCOP: 0, exchangeRate: 0 }
    : resolveContributionExchange({ usd: amountUsd, mode: conversionMode, cop: amountCop, trm: manualRate });
  const todayTrm = currentTrm();
  const deviation = trmDeviation(exchange.exchangeRate, todayTrm);
  const deviationHigh = exceedsTrmWarning(deviation);
  const sharePreview = amountUsd && (totalAfter || totalWithdrawal)
    ? calcularCuotas({ tipo: type, monto: amountUsd, valorFondo: totalAfter, cuotasActuales: cuotasCirc(), cuotasRetiroTotal: totalWithdrawal ? personShares : null })
    : null;
  const orphanValue = totalWithdrawal && sharePreview?.cuotasNuevas === 0 ? totalAfter : 0;
  const shareChange = sharePreview ? participacion({ cuotasPersona: personShares, cuotasTotal: cuotasCirc(), cuotasMovimiento: sharePreview.cuotas }) : null;
  const whenLabel = dateMode === 'now' ? 'Ahora' : date ? `${fmtDateShort(date)} ${date.slice(0, 4)}, ${time || '00:00'}` : '—';

  useEffect(() => {
    clearError('movement');
  }, [usd, cop, exchangeRate, fundAfter, type, person, conversionMode, withdrawAll]);

  const amountsError = () => movementAmountsError({
    type, amountUsd, exchange, conversionMode, fundAfter, totalAfter, totalWithdrawal,
    person: selectedPerson, personShares, sharesOutstanding: cuotasCirc(),
  });

  const goToStep = (next: number) => {
    if (next >= 2 && !selectedPerson) return status('movement', 'Elige un participante', 'err');
    if (next >= 3) {
      const error = amountsError();
      if (error) return status('movement', error, 'err');
    }
    status('movement', '');
    setStep(next);
  };

  const backToStep = (next: number) => {
    status('movement', '');
    setStep(next);
  };

  const submit = async () => {
    const fecha = pickedDateTime(dateMode, date, time);
    const error = amountsError();
    if (error) return status('movement', error, 'err');
    if (!fecha) return status('movement', 'Selecciona una fecha', 'err');

    const payload = buildMovementPayload({ fecha, person: selectedPerson, type, amountUsd, exchange, fundAfter: totalAfter, trm: currentTrm(), totalWithdrawal });
    await mutate('movement', 'Guardando...', () => postMovimiento(payload, adminKey), () => {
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
    if (mode === 'partial') return;
    const prefill = withdrawAllPrefill(participantBalance, latest()?.valor_total || 0);
    setUsd(prefill.usd);
    setFundAfter(prefill.fundAfter);
  };

  return {
    step, type, setType, withdrawAll, setPerson, usd, setUsd, cop, setCop, exchangeRate, setExchangeRate,
    conversionMode, setConversionMode, fundAfter, setFundAfter, dateMode, setDateMode, date, setDate, time, setTime,
    participants, selectedPerson, participantBalance, personShares, totalWithdrawal, amountUsd, exchange, todayTrm,
    deviationHigh, deviation, totalAfter, sharePreview, orphanValue, shareChange, whenLabel, currentQuota: precioCuota(),
    goToStep, backToStep, submit, chooseWithdrawMode,
  };
}

export type MovementFormState = ReturnType<typeof useMovementForm>;
