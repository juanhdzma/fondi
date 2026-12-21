import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_FUND, S } from '../../../state/state';
import { FundForm } from './FundForm';
import type { FundFormState } from './useFundForm';

const pick = { mode: 'now', setMode: () => {}, date: '2026-03-02', setDate: () => {}, time: '09:00', setTime: () => {}, fecha: undefined };

const form = (over: Partial<FundFormState> = {}) =>
  ({ value: '', setValue: () => {}, pick, totalValue: 0, preview: { data: null, error: '', set: () => {} }, request: async () => {}, confirming: false, setConfirming: () => {}, submit: async () => {}, ...over }) as unknown as FundFormState;

beforeEach(() => { S.fondo = EMPTY_FUND; });

describe('FundForm', () => {
  it('shows the last known value as context', () => {
    S.fondo = { ultima: { valor_total: 1100 }, fecha_minima: null, frescura: null };
    expect(renderToStaticMarkup(<FundForm form={form()} busy={false} />)).toContain('Último valor: US$ 1.100,00');
  });

  it('prefers the share preview once a value is typed', () => {
    const html = renderToStaticMarkup(<FundForm form={form({ totalValue: 1200, preview: { data: { precio_cuota: 1.2, cambio_pct: 20, aviso: null }, error: '', set: () => {} } })} busy={false} />);
    expect(html).toContain('Nueva cuota → US$ 1,2000 (+20,00%)');
  });

  it('shows the preview error from the backend when it fails', () => {
    const html = renderToStaticMarkup(<FundForm form={form({ totalValue: 5, preview: { data: null, error: 'No hay cuotas en circulación', set: () => {} } })} busy={false} />);
    expect(html).toContain('No hay cuotas en circulación');
  });

  it('shows the saving text and disables the button while busy', () => {
    expect(renderToStaticMarkup(<FundForm form={form()} busy />)).toMatch(/disabled=""[^>]*>Guardando\.\.\./);
  });
});
