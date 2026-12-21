import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { S, type ConversionPreview } from '../../../state/state';
import { movementTypeInfo, typeFormOptions } from '../../../utils/movement-types';
import { COP, fmt, fmtN, fmtPct, fmtQuota, fmtSigned } from '../../../utils/format';
import { staggered, reveal } from '../../../theme/motion';
import { Icon } from '../../common/Icon';
import { ParticipantPicker } from '../../common/ParticipantPicker';
import { Segmented } from '../../common/Segmented';
import { DateTimeField } from '../shared/DateTimeField';
import { MoneyInput } from '../shared/MoneyInput';
import { movementHint } from '../shared/preview-hints';
import { StatusText } from '../shared/StatusText';
import { SAVING, type ConversionMode, type Status } from '../shared/types';
import type { MovementFormState } from './useMovementForm';

const WITHDRAW_OPTIONS = [{ value: 'partial', label: 'Parcial' }, { value: 'all', label: 'Retirar todo' }] as const;
const CONVERSION_OPTIONS = [{ value: 'cop', label: 'Monto COP' }, { value: 'trm', label: 'TRM aplicada' }] as const;
const STEPS = ['Quién', 'Montos', 'Confirmar'];

const amountLabel = (totalWithdrawal: boolean) => (totalWithdrawal ? S.meta.retiro_total.monto : S.meta.etiqueta_monto);
const typeLabel = (type: string) => movementTypeInfo(type)?.etiqueta ?? type;

function contributionRateHint({ conversionMode, amountUsd, conversion, conversionError, todayTrm }: {
  conversionMode: ConversionMode;
  amountUsd: number;
  conversion: ConversionPreview | null;
  conversionError: string;
  todayTrm: number | null;
}) {
  const byTrm = conversionMode === 'trm';
  if (!amountUsd) return byTrm ? 'Ingresa la tasa real de esta compra; puede diferir de la TRM de hoy.' : 'Ingresa lo pagado en COP y calculamos la TRM aplicada.';
  if (!conversion) return conversionError || (byTrm ? 'Ingresa la TRM aplicada al aporte.' : 'Ingresa el monto pagado en COP.');
  const applied = byTrm ? `Equivale a ${COP(conversion.monto_cop)}` : `TRM aplicada: ${fmtN(conversion.trm_aplicada)}`;
  const today = todayTrm ? ` · Hoy: ${fmtN(todayTrm)}` : '';
  return `${applied}${today}${conversion.aviso ? ` · ${conversion.aviso}` : ''}`;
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
  const { eligible, selectedPerson, selectPerson, participantBalance, type, selectType } = form;
  return (
    <div className="movement-form-grid">
      <div className="form-group">
        <div className="form-label" id="lbl-persona">Participante</div>
        <ParticipantPicker names={eligible.map(participant => participant.nombre)} value={selectedPerson} onChange={selectPerson} labelledBy="lbl-persona" />
        <div className="form-hint">{selectedPerson ? `Saldo actual: ${fmt(participantBalance)}` : 'No hay participantes visibles activos.'}</div>
      </div>
      <div className="form-group">
        <div className="form-label" id="lbl-tipo">Tipo</div>
        <Segmented variant="tipo" options={typeFormOptions(S.meta.tipos)} value={type} onChange={selectType} layoutId="movement-type" labelledBy="lbl-tipo" />
      </div>
    </div>
  );
}

function AmountsStep({ form }: { form: MovementFormState }) {
  const { selectedPerson, type, typeInfo, needsConversion, canWithdrawAll, withdrawAll, chooseWithdrawMode, totalWithdrawal, usd, setUsd,
    conversionMode, setConversionMode, cop, setCop, exchangeRate, setExchangeRate, fundAfter, setFundAfter,
    sharePreview, previewError, amountUsd, conversion, conversionError, todayTrm } = form;
  const trmHint = needsConversion ? contributionRateHint({ conversionMode, amountUsd, conversion, conversionError, todayTrm }) : '';
  const hint = movementHint(sharePreview, previewError);
  const lastValue = S.fondo.ultima?.valor_total;
  return (
    <>
      <p className="step-context">{selectedPerson} · {typeLabel(type)}</p>
      {typeInfo?.permite_retiro_total && canWithdrawAll && (
        <div className="form-group">
          <div className="form-label" id="lbl-retiro">Cuánto retira</div>
          <Segmented options={WITHDRAW_OPTIONS} value={withdrawAll ? 'all' : 'partial'} onChange={chooseWithdrawMode} layoutId="withdraw-mode" labelledBy="lbl-retiro" />
        </div>
      )}
      <div className="form-group">
        <label className="form-label" htmlFor="f-monto">{amountLabel(totalWithdrawal)} (USD)</label>
        <MoneyInput id="f-monto" value={usd} onChange={setUsd} prefix="US$" describedBy={totalWithdrawal && sharePreview?.nota ? 'f-monto-hint' : undefined} />
        {totalWithdrawal && sharePreview?.nota && <div className="form-hint" id="f-monto-hint">{sharePreview.nota}</div>}
      </div>
      {needsConversion && (
        <div className="form-group conversion-group">
          <div className="conversion-controls">
            <div>
              <div className="form-label" id="lbl-conversion">Conversión del aporte</div>
              <Segmented options={CONVERSION_OPTIONS} value={conversionMode} onChange={setConversionMode} layoutId="conversion-mode" labelledBy="lbl-conversion" />
            </div>
            <div className="conversion-field">
              <label className="sr-only" htmlFor={conversionMode === 'cop' ? 'f-monto-cop' : 'f-trm'}>{conversionMode === 'cop' ? 'Monto pagado en COP' : 'TRM aplicada al aporte'}</label>
              {conversionMode === 'cop'
                ? <MoneyInput id="f-monto-cop" value={cop} onChange={setCop} decimals={0} suffix="COP" placeholder="0" describedBy="f-conversion-hint" />
                : <MoneyInput id="f-trm" value={exchangeRate} onChange={setExchangeRate} suffix="COP/USD" placeholder="4.000,00" describedBy="f-conversion-hint" />}
            </div>
          </div>
          <div className={`form-hint${conversion?.aviso ? ' notice' : ''}`} id="f-conversion-hint" role="status">{trmHint}</div>
        </div>
      )}
      <div className="form-group">
        <label className="form-label" htmlFor="f-valor-mov">Valor del fondo después (USD) <span className="required">*</span></label>
        <MoneyInput id="f-valor-mov" value={fundAfter} onChange={setFundAfter} prefix="US$" describedBy="f-valor-mov-hint" />
        <div className="form-hint" id="f-valor-mov-hint">{hint || (lastValue !== undefined ? `Antes del movimiento: ${fmt(lastValue)}` : '')}</div>
      </div>
    </>
  );
}

function Receipt({ form }: { form: MovementFormState }) {
  const { sharePreview, type, totalWithdrawal, whenLabel, selectedPerson, amountUsd, conversion, totalAfter, shareChange } = form;
  if (!sharePreview) return null;
  return (
    <div className="receipt" role="group" aria-label="Resumen del movimiento">
      <div className="receipt-row"><b>{totalWithdrawal ? S.meta.retiro_total.recibo : typeLabel(type).toUpperCase()}</b><span>{whenLabel}</span></div>
      <hr />
      <div className="receipt-row"><span>Participante</span><span>{selectedPerson}</span></div>
      <div className="receipt-row"><span>{amountLabel(totalWithdrawal)}</span><span>{fmt(amountUsd)}</span></div>
      {conversion && <div className="receipt-row"><span>Pagado</span><span>{COP(conversion.monto_cop)}</span></div>}
      {conversion && <div className="receipt-row"><span>TRM aplicada</span><span>{fmtN(conversion.trm_aplicada)}</span></div>}
      <div className="receipt-row"><span>Fondo después</span><span>{fmt(totalAfter)}</span></div>
      <hr />
      <div className="receipt-row"><span>Precio de cuota</span><span>{fmtQuota(sharePreview.precio_antes)}</span></div>
      <div className="receipt-row"><span>Cuotas</span><b>{fmtSigned(sharePreview.cuotas, fmtN)}{totalWithdrawal ? ` ${S.meta.retiro_total.cuotas}` : ''}</b></div>
      {shareChange && <div className="receipt-row"><span>Participación</span><b>{fmtPct(shareChange.antes)}% → {fmtPct(shareChange.despues)}%</b></div>}
      <div className="receipt-row"><span>Nueva cuota</span><span>{fmtQuota(sharePreview.precio_despues)}</span></div>
    </div>
  );
}

function ConfirmStep({ form }: { form: MovementFormState }) {
  const { sharePreview, previewError, pick } = form;
  return (
    <>
      <Receipt form={form} />
      {!sharePreview && (previewError
        ? <div className="err-msg" role="alert">{previewError}</div>
        : <div className="form-hint" role="status">Calculando el recibo…</div>)}
      {sharePreview?.aviso && <div className="form-hint notice" role="status">{sharePreview.aviso}</div>}
      <DateTimeField pick={pick} />
    </>
  );
}

export function MovementForm({ form, status, busy, locked = false }: { form: MovementFormState; status?: Status; busy: boolean; locked?: boolean }) {
  const { step, selectedPerson, sharePreview, backToStep, goToStep, submit } = form;
  const stepArea = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else stepArea.current?.focus();
  }, [step]);
  return (
    <motion.section key="movement" className="card admin-card-primary" aria-labelledby="movement-title" {...reveal(staggered(0))}>
      <h2 className="section-title" id="movement-title">Nuevo movimiento</h2>
      <Stepper form={form} />
      <div ref={stepArea} tabIndex={-1} role="group" aria-label={`Paso ${step} de ${STEPS.length}: ${STEPS[step - 1]}`}>
        {step === 1 && <WhoStep form={form} />}
        {step === 2 && <AmountsStep form={form} />}
        {step === 3 && <ConfirmStep form={form} />}
      </div>
      <div className="step-footer">
        <StatusText status={status} />
        <div className="step-buttons">
          {step > 1 && <button className="btn btn-dim" type="button" onClick={() => backToStep(step - 1)}>Atrás</button>}
          {step < 3
            ? <button className="btn btn-green btn-block" type="button" disabled={!selectedPerson} onClick={() => void goToStep(step + 1)}>Continuar</button>
            : <button className="btn btn-green btn-block" type="button" disabled={busy || locked || !selectedPerson || !sharePreview} onClick={() => void submit()}>{busy ? SAVING : 'Guardar movimiento'}</button>}
        </div>
      </div>
    </motion.section>
  );
}
