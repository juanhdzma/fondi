import { motion } from 'motion/react';
import { fmt, fmtQuotaUsd, fmtSignedPct } from '../../utils/format.js';
import { quotaChangePct } from '../../utils/quota-change';
import { cuotasCirc, latest } from '../../domain/computed.js';
import { staggered, reveal } from '../../theme/motion';
import { DateTimeField } from './DateTimeField';
import { MoneyInput } from './MoneyInput';
import { StatusText } from './StatusText';
import type { Status } from './types';
import type { FundFormState } from './useFundForm';

export function FundForm({ form, status, busy }: { form: FundFormState; status?: Status; busy: boolean }) {
  const { value, setValue, totalValue, valuationQuota, currentQuota, hasHistory, dateMode, setDateMode, date, setDate, time, setTime, submit } = form;
  const hint = !totalValue || !cuotasCirc()
    ? !totalValue || hasHistory ? '' : `Primer registro — cuota inicial = ${fmtQuotaUsd(totalValue)}`
    : `Nueva cuota → ${fmtQuotaUsd(valuationQuota)} (${fmtSignedPct(quotaChangePct(valuationQuota, currentQuota))})`;
  return (
    <motion.section key="fund" className="card admin-card-primary" aria-labelledby="fund-title" {...reveal(staggered(0))}>
      <h2 className="section-title" id="fund-title">Actualizar valor del fondo</h2>
      <div className="form-group">
        <label className="form-label" htmlFor="f-valor">Valor total del portafolio (USD)</label>
        <MoneyInput id="f-valor" value={value} onChange={setValue} />
        <div className="form-hint">{hint || (hasHistory ? `Último valor: ${fmt(latest()!.valor_total)}` : '')}</div>
      </div>
      <DateTimeField mode={dateMode} setMode={setDateMode} date={date} setDate={setDate} time={time} setTime={setTime} />
      <div className="step-footer">
        <StatusText status={status} />
        <div className="step-buttons">
          <button className="btn btn-green btn-block" type="button" disabled={busy} onClick={() => void submit()}>{busy ? 'Guardando...' : 'Guardar valuación'}</button>
        </div>
      </div>
    </motion.section>
  );
}
