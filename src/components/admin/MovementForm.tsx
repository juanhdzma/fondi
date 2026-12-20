import { motion } from 'motion/react';
import { latest } from '../../domain/computed.js';
import { S } from '../../state/state.js';
import { typeFormOptions } from '../../utils/movement-types';
import { COP, fmt, fmtN, fmtPct, fmtQuota, fmtQuotaUsd, fmtSignedPct } from '../../utils/format.js';
import { quotaChangePct } from '../../utils/quota-change';
import { staggered, reveal } from '../../theme/motion';
import { Icon } from '../common/Icon';
import { ParticipantPicker } from '../common/ParticipantPicker';
import { Segmented } from '../common/Segmented';
import { DateTimeField } from './DateTimeField';
import { MoneyInput } from './MoneyInput';
import { StatusText } from './StatusText';
import type { ConversionMode, Status } from './types';
import type { MovementFormState } from './useMovementForm';

const WITHDRAW_OPTIONS = [{ value: 'partial', label: 'Parcial' }, { value: 'all', label: 'Retirar todo' }] as const;
const CONVERSION_OPTIONS = [{ value: 'cop', label: 'Monto COP' }, { value: 'trm', label: 'TRM aplicada' }] as const;
const STEPS = ['Quién', 'Montos', 'Confirmar'];

function contributionRateHint({ conversionMode, amountUsd, exchange, todayTrm, deviation, deviationHigh }: {
  conversionMode: ConversionMode;
  amountUsd: number;
  exchange: { amountCOP: number; exchangeRate: number };
  todayTrm: number | null;
  deviation: number;
  deviationHigh: boolean;
}) {
  const byTrm = conversionMode === 'trm';
  if (!amountUsd) return byTrm ? 'Ingresa la tasa real de esta compra; puede diferir de la TRM de hoy.' : 'Ingresa lo pagado en COP y calculamos la TRM aplicada.';
  if (!exchange.exchangeRate) return byTrm ? 'Ingresa la TRM aplicada al aporte.' : 'Ingresa el monto pagado en COP.';
  const applied = byTrm ? `Equivale a ${COP(exchange.amountCOP)}` : `TRM aplicada: ${fmtN(exchange.exchangeRate)}`;
  const today = todayTrm ? ` · Hoy: ${fmtN(todayTrm)}` : '';
  const side = exchange.exchangeRate > (todayTrm || 0) ? 'por encima' : 'por debajo';
  const warning = deviationHigh ? ` · Confirma: ${Math.round(deviation * 100)}% ${side}; se guardará esta tasa.` : '';
  return `${applied}${today}${warning}`;
}

function Stepper({ form }: { form: MovementFormState }) {
  const { step, backToStep } = form;
  return (
    <ol className="stepper">
      {STEPS.map((label, index) => {
        const number = index + 1;
        return (
          <li key={label} className={number < step ? 'done' : number === step ? 'current' : ''}>
            <button type="button" disabled={number > step} aria-current={number === step ? 'step' : undefined} onClick={() => backToStep(number)}>
              <span className="step-dot">{number < step ? <Icon name="check" className="ic" /> : number}</span>
              {label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function WhoStep({ form }: { form: MovementFormState }) {
  const { participants, selectedPerson, setPerson, participantBalance, type, setType } = form;
  return (
    <div className="movement-form-grid">
      <div className="form-group">
        <div className="form-label" id="lbl-persona">Participante</div>
        <ParticipantPicker names={participants} value={selectedPerson} onChange={setPerson} labelledBy="lbl-persona" />
        <div className="form-hint">{selectedPerson ? `Saldo actual: ${fmt(participantBalance)}` : 'No hay participantes visibles activos.'}</div>
      </div>
      <div className="form-group">
        <div className="form-label" id="lbl-tipo">Tipo</div>
        <Segmented variant="tipo" options={typeFormOptions(S.meta.tipos)} value={type} onChange={setType} layoutId="movement-type" labelledBy="lbl-tipo" />
      </div>
    </div>
  );
}

function AmountsStep({ form }: { form: MovementFormState }) {
  const { selectedPerson, type, personShares, withdrawAll, chooseWithdrawMode, totalWithdrawal, usd, setUsd, participantBalance,
    conversionMode, setConversionMode, cop, setCop, exchangeRate, setExchangeRate, deviationHigh, fundAfter, setFundAfter,
    sharePreview, currentQuota, amountUsd, exchange, todayTrm, deviation } = form;
  const trmHint = type === 'retiro' ? '' : contributionRateHint({ conversionMode, amountUsd, exchange, todayTrm, deviation, deviationHigh });
  const movementHint = sharePreview
    ? `Nueva cuota → ${fmtQuotaUsd(sharePreview.precioDespues)} (${fmtSignedPct(quotaChangePct(sharePreview.precioDespues, currentQuota))})`
    : '';
  return (
    <>
      <p className="step-context">{selectedPerson} · {type === 'aporte' ? 'Aporte' : 'Retiro'}</p>
      {type === 'retiro' && personShares > 0 && (
        <div className="form-group">
          <div className="form-label" id="lbl-retiro">Cuánto retira</div>
          <Segmented options={WITHDRAW_OPTIONS} value={withdrawAll ? 'all' : 'partial'} onChange={chooseWithdrawMode} layoutId="withdraw-mode" labelledBy="lbl-retiro" />
        </div>
      )}
      <div className="form-group">
        <label className="form-label" htmlFor="f-monto">{totalWithdrawal ? 'Monto recibido (USD)' : 'Monto (USD)'}</label>
        <MoneyInput id="f-monto" value={usd} onChange={setUsd} />
        {totalWithdrawal && <div className="form-hint">Se retiran sus {fmtN(personShares)} cuotas. Saldo estimado: {fmt(participantBalance)}; pon lo que recibió de verdad.</div>}
      </div>
      {type === 'aporte' && (
        <div className="form-group conversion-group">
          <div className="conversion-controls">
            <div>
              <div className="form-label" id="lbl-conversion">Conversión del aporte</div>
              <Segmented options={CONVERSION_OPTIONS} value={conversionMode} onChange={setConversionMode} layoutId="conversion-mode" labelledBy="lbl-conversion" />
            </div>
            <div className="conversion-field">
              <label className="sr-only" htmlFor={conversionMode === 'cop' ? 'f-monto-cop' : 'f-trm'}>{conversionMode === 'cop' ? 'Monto pagado en COP' : 'TRM aplicada al aporte'}</label>
              {conversionMode === 'cop'
                ? <MoneyInput id="f-monto-cop" value={cop} onChange={setCop} decimals={0} suffix="COP" placeholder="0" />
                : <MoneyInput id="f-trm" value={exchangeRate} onChange={setExchangeRate} suffix="COP/USD" placeholder="4.000,00" />}
            </div>
          </div>
          <div className={`form-hint${deviationHigh ? ' notice' : ''}`} role="status" aria-live="polite">{trmHint}</div>
        </div>
      )}
      <div className="form-group">
        <label className="form-label" htmlFor="f-valor-mov">Valor del fondo después (USD) <span className="required">*</span></label>
        <MoneyInput id="f-valor-mov" value={fundAfter} onChange={setFundAfter} />
        <div className="form-hint">{movementHint || (latest() ? `Antes del movimiento: ${fmt(latest()!.valor_total)}` : '')}</div>
      </div>
    </>
  );
}

function ConfirmStep({ form }: { form: MovementFormState }) {
  const { sharePreview, type, totalWithdrawal, whenLabel, selectedPerson, amountUsd, exchange, totalAfter, shareChange, orphanValue,
    dateMode, setDateMode, date, setDate, time, setTime } = form;
  if (!sharePreview) return null;
  return (
    <>
      <div className="receipt" role="group" aria-label="Resumen del movimiento">
        <div className="receipt-row"><b>{type === 'aporte' ? 'APORTE' : totalWithdrawal ? 'RETIRO TOTAL' : 'RETIRO'}</b><span>{whenLabel}</span></div>
        <hr />
        <div className="receipt-row"><span>Participante</span><span>{selectedPerson}</span></div>
        <div className="receipt-row"><span>{totalWithdrawal ? 'Monto recibido' : 'Monto'}</span><span>{fmt(amountUsd)}</span></div>
        {type === 'aporte' && <div className="receipt-row"><span>Pagado</span><span>{COP(exchange.amountCOP)}</span></div>}
        {type === 'aporte' && <div className="receipt-row"><span>TRM aplicada</span><span>{fmtN(exchange.exchangeRate)}</span></div>}
        <div className="receipt-row"><span>Fondo después</span><span>{fmt(totalAfter)}</span></div>
        <hr />
        <div className="receipt-row"><span>Precio de cuota</span><span>{fmtQuota(sharePreview.precioAntes)}</span></div>
        <div className="receipt-row"><span>Cuotas</span><b>{sharePreview.cuotas >= 0 ? '+' : '−'}{fmtN(Math.abs(sharePreview.cuotas))}{totalWithdrawal ? ' (todas)' : ''}</b></div>
        {shareChange && <div className="receipt-row"><span>Participación</span><b>{fmtPct(shareChange.antes)}% → {fmtPct(shareChange.despues)}%</b></div>}
        <div className="receipt-row"><span>Nueva cuota</span><span>{fmtQuota(sharePreview.precioDespues)}</span></div>
      </div>
      {orphanValue > 0 && <div className="form-hint notice" role="status">No queda nadie con cuotas: los {fmt(orphanValue)} del fondo los toma el próximo aporte.</div>}
      <DateTimeField mode={dateMode} setMode={setDateMode} date={date} setDate={setDate} time={time} setTime={setTime} />
    </>
  );
}

export function MovementForm({ form, status, busy }: { form: MovementFormState; status?: Status; busy: boolean }) {
  const { step, selectedPerson, backToStep, goToStep, submit } = form;
  return (
    <motion.section key="movement" className="card admin-card-primary" aria-labelledby="movement-title" {...reveal(staggered(0))}>
      <h2 className="section-title" id="movement-title">Nuevo movimiento</h2>
      <Stepper form={form} />
      {step === 1 && <WhoStep form={form} />}
      {step === 2 && <AmountsStep form={form} />}
      {step === 3 && <ConfirmStep form={form} />}
      <div className="step-footer">
        <StatusText status={status} />
        <div className="step-buttons">
          {step > 1 && <button className="btn btn-dim" type="button" onClick={() => backToStep(step - 1)}>Atrás</button>}
          {step < 3
            ? <button className="btn btn-green btn-block" type="button" disabled={!selectedPerson} onClick={() => goToStep(step + 1)}>Continuar</button>
            : <button className="btn btn-green btn-block" type="button" disabled={busy || !selectedPerson} onClick={() => void submit()}>{busy ? 'Guardando...' : 'Guardar movimiento'}</button>}
        </div>
      </div>
    </motion.section>
  );
}
