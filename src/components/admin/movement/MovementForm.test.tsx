import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_META, S, type MovementPreview } from '../../../state/state';
import { MovementForm } from './MovementForm';
import type { MovementFormState } from './useMovementForm';

const preview: MovementPreview = {
  precio_antes: 1, cuotas: 50, precio_despues: 1.1, cambio_precio_pct: 10, participacion_antes_pct: 0, participacion_despues_pct: 33.3, aviso: null, nota: null,
};

const APORTE = { valor: 'aporte', etiqueta: 'Aporte', etiqueta_filtro: 'Aportes', requiere_conversion: true, permite_retiro_total: false, tono: 'pos' as const };
const RETIRO = { valor: 'retiro', etiqueta: 'Retiro', etiqueta_filtro: 'Retiros', requiere_conversion: false, permite_retiro_total: true, tono: 'neg' as const };

const pick = { mode: 'now', setMode: () => {}, date: '2026-03-02', setDate: () => {}, time: '09:00', setTime: () => {}, fecha: undefined, error: '', reset: () => {} } as const;

function form(over: Partial<MovementFormState> = {}): MovementFormState {
  const noop = () => {};
  return {
    step: 1, type: 'aporte', typeInfo: APORTE, needsConversion: true, selectType: noop, withdrawAll: false, selectPerson: noop, usd: '', setUsd: noop, cop: '', setCop: noop, exchangeRate: '', setExchangeRate: noop,
    conversionMode: 'cop', setConversionMode: noop, fundAfter: '', setFundAfter: noop, pick, eligible: [{ nombre: 'Ana' }, { nombre: 'Beto' }],
    selectedPerson: 'Ana', participantBalance: 660, canWithdrawAll: true, totalWithdrawal: false, amountUsd: 100, todayTrm: 4000,
    conversion: null, conversionError: '', totalAfter: 1100, sharePreview: null, previewError: '', shareChange: null, whenLabel: 'Ahora',
    goToStep: async () => {}, backToStep: noop, submit: async () => {}, chooseWithdrawMode: noop, ...over,
  } as unknown as MovementFormState;
}

beforeEach(() => {
  S.meta = {
    ...EMPTY_META, tipos: [APORTE, RETIRO], etiqueta_monto: 'Monto',
    retiro_total: { recibo: 'RETIRO TOTAL', monto: 'Monto recibido', cuotas: '(todas)' },
  };
});

const render = (state: MovementFormState, busy = false) => renderToStaticMarkup(<MovementForm form={state} busy={busy} />);

describe('MovementForm', () => {
  it('step 1 asks who and the type, with the balance of the selected person', () => {
    const html = render(form());
    expect(html).toContain('Participante');
    expect(html).toContain('Saldo actual: US$ 660,00');
    expect(html).toContain('tipo-btn pos sel" aria-pressed="true"><span class="control-selection"></span><span class="control-label">Aporte</span>');
    expect(html).toContain('tipo-btn neg" aria-pressed="false"><span class="control-label">Retiro</span>');
    expect(html).toMatch(/<li class="current"><button[^>]*aria-current="step"[^>]*>.*Quién/);
  });

  it('says so when no participant can receive movements and keeps Continuar disabled', () => {
    const html = render(form({ eligible: [], selectedPerson: '' }));
    expect(html).toContain('No hay participantes visibles activos.');
    expect(html).toMatch(/<button class="btn btn-green btn-block" type="button" disabled=""[^>]*>Continuar/);
  });

  it('step 2 of a contribution shows the conversion with the backend notice and the note of the rate', () => {
    const html = render(form({ step: 2, conversion: { monto_cop: 400000, trm_aplicada: 4000, aviso: 'Confirma: 20% por encima de la TRM de hoy; se guardará esta tasa.' } }));
    expect(html).toContain('Conversión del aporte');
    expect(html).toContain('TRM aplicada: 4.000,00 · Hoy: 4.000,00 · Confirma: 20% por encima de la TRM de hoy; se guardará esta tasa.');
    expect(html).toContain('form-hint notice');
  });

  it('step 2 shows the conversion error when the preview failed', () => {
    expect(render(form({ step: 2, conversionError: 'Monto: debe ser un número' }))).toContain('Monto: debe ser un número');
  });

  it('step 2 of a withdrawal offers withdrawing everything only when the backend allows it', () => {
    const html = render(form({ step: 2, type: 'retiro', typeInfo: RETIRO, needsConversion: false }));
    expect(html).toContain('Retirar todo');
    expect(html).not.toContain('Conversión del aporte');
    expect(render(form({ step: 2, type: 'retiro', typeInfo: RETIRO, needsConversion: false, canWithdrawAll: false }))).not.toContain('Retirar todo');
  });

  it('step 2 of a total withdrawal shows the note the backend wrote about the burned shares', () => {
    const nota = 'Se retiran sus 600,0000 cuotas. Saldo estimado: US$ 660,00; pon lo que recibió de verdad.';
    const html = render(form({
      step: 2, type: 'retiro', typeInfo: RETIRO, needsConversion: false, withdrawAll: true, totalWithdrawal: true,
      sharePreview: { ...preview, nota },
    }));
    expect(html).toContain('Monto recibido (USD)');
    expect(html).toContain(nota);
  });

  it('step 3 prints the receipt with the figures from the previews', () => {
    const html = render(form({
      step: 3, sharePreview: preview, conversion: { monto_cop: 400000, trm_aplicada: 4000, aviso: null },
      shareChange: { antes: 0, despues: 33.3 },
    }));
    expect(html).toContain('<b>APORTE</b>');
    expect(html).toContain('<span>Pagado</span><span>$ 400.000</span>');
    expect(html).toContain('<span>TRM aplicada</span><span>4.000,00</span>');
    expect(html).toContain('+50,00');
    expect(html).toContain('0,00% → 33,30%');
    expect(html).toContain('Guardar movimiento');
  });

  it('step 3 shows a total withdrawal as such and warns when nobody keeps shares', () => {
    const html = render(form({ step: 3, type: 'retiro', totalWithdrawal: true, sharePreview: { ...preview, cuotas: -600, aviso: 'No queda nadie con cuotas: los US$ 50,00 del fondo los toma el próximo aporte.' } }));
    expect(html).toContain('<b>RETIRO TOTAL</b>');
    expect(html).toContain('−600,00 (todas)');
    expect(html).toContain('No queda nadie con cuotas: los US$ 50,00 del fondo los toma el próximo aporte.');
  });

  it('step 3 keeps the date field and shows why there is no receipt when the preview failed', () => {
    const html = render(form({ step: 3, sharePreview: null, previewError: 'La fecha no puede ser anterior a la última valuación (1 mar, 09:00)' }));
    expect(html).toContain('role="alert">La fecha no puede ser anterior a la última valuación (1 mar, 09:00)');
    expect(html).not.toContain('class="receipt"');
    expect(html).toContain('date-options');
    expect(html).toMatch(/disabled=""[^>]*>Guardar movimiento/);
  });

  it('step 3 says it is calculating while the receipt reloads', () => {
    const html = render(form({ step: 3, sharePreview: null }));
    expect(html).toContain('Calculando el recibo…');
  });

  it('disables the save button, without the saving text, while another section is writing', () => {
    const html = renderToStaticMarkup(<MovementForm form={form({ step: 3, sharePreview: preview })} busy={false} locked />);
    expect(html).toMatch(/disabled=""[^>]*>Guardar movimiento/);
  });

  it('disables the save button and shows the saving text while busy', () => {
    const html = render(form({ step: 3, sharePreview: preview }), true);
    expect(html).toMatch(/disabled=""[^>]*>Guardando\.\.\./);
  });

  it('labels the step area for assistive technology', () => {
    expect(render(form({ step: 2 }))).toContain('aria-label="Paso 2 de 3: Montos"');
  });
});
