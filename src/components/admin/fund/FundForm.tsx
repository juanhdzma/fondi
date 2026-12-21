import { motion } from 'motion/react';
import { fmt } from '../../../utils/format';
import { S } from '../../../state/state';
import { staggered, reveal } from '../../../theme/motion';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { DateTimeField } from '../shared/DateTimeField';
import { MoneyInput } from '../shared/MoneyInput';
import { fundHint } from '../shared/preview-hints';
import { StatusText } from '../shared/StatusText';
import { SAVING, type Status } from '../shared/types';
import type { FundFormState } from './useFundForm';

export function FundForm({ form, status, busy, locked = false }: { form: FundFormState; status?: Status; busy: boolean; locked?: boolean }) {
  const { value, setValue, totalValue, preview, pick, confirming, setConfirming, request, submit } = form;
  const hint = fundHint(totalValue, preview.data, preview.error);
  return (
    <motion.section key="fund" className="card admin-card-primary" aria-labelledby="fund-title" {...reveal(staggered(0))}>
      <h2 className="section-title" id="fund-title">Actualizar valor del fondo</h2>
      <div className="form-group">
        <label className="form-label" htmlFor="f-valor">Valor total del portafolio (USD)</label>
        <MoneyInput id="f-valor" value={value} onChange={setValue} prefix="US$" describedBy="f-valor-hint" />
        <div className="form-hint" id="f-valor-hint">{hint || (S.fondo.ultima ? `Último valor: ${fmt(S.fondo.ultima.valor_total)}` : '')}</div>
      </div>
      <DateTimeField pick={pick} />
      <div className="step-footer">
        <StatusText status={status} />
        <div className="step-buttons">
          <button className="btn btn-green btn-block" type="button" disabled={busy || locked} onClick={() => void request()}>{busy ? SAVING : 'Guardar valuación'}</button>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Confirmar valuación"
        description={preview.data?.aviso ?? ''}
        action="Guardar valuación"
        tone="primary"
        onConfirm={() => void submit()}
      />
    </motion.section>
  );
}
