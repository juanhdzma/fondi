import { fmtQuotaUsd, fmtSignedPct } from '../../../utils/format';
import type { FundPreview, MovementPreview } from '../../../state/state';

export function fundHint(totalValue: number, data: FundPreview | null, error: string) {
  if (!totalValue) return '';
  if (!data) return error;
  return data.primer_registro
    ? `Primer registro — cuota inicial = ${fmtQuotaUsd(data.precio_cuota)}`
    : `Nueva cuota → ${fmtQuotaUsd(data.precio_cuota)} (${fmtSignedPct(data.cambio_pct)})`;
}

export function movementHint(data: MovementPreview | null, error: string) {
  return data ? `Nueva cuota → ${fmtQuotaUsd(data.precio_despues)} (${fmtSignedPct(data.cambio_precio_pct)})` : error;
}
