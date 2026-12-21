import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EMPTY_META, S, type MovementGroup, type MovementRow } from '../../state/state';
import { MovementTimeline } from './MovementTimeline';

const row = (over: Partial<MovementRow>): MovementRow => ({
  id: 1, fecha: '2026-04-02T09:30', persona: 'Ana', tipo: 'aporte', monto_firmado: 100, etiqueta_tipo: 'Aporte', cuando: '2 abr, 09:30', detalle: '$ 400.000 · TRM 4.000', ...over,
});

const groups: MovementGroup[] = [
  { mes: '2026-04', titulo: 'Abr', anio: '2026', conteo: '2 mov.', items: [
    row({}),
    row({ id: 2, tipo: 'retiro', monto_firmado: -10, etiqueta_tipo: 'Retiro', detalle: 'Retiró 10,00% de su saldo', cuando: '1 abr' }),
  ] },
];

describe('MovementTimeline', () => {
  S.meta = { ...EMPTY_META, tipos: [
    { valor: 'aporte', etiqueta: 'Aporte', etiqueta_filtro: 'Aportes', requiere_conversion: true, permite_retiro_total: false, tono: 'pos' },
    { valor: 'retiro', etiqueta: 'Retiro', etiqueta_filtro: 'Retiros', requiere_conversion: false, permite_retiro_total: true, tono: 'neg' },
  ] };
  const html = renderToStaticMarkup(<MovementTimeline groups={groups} />);

  it('titles each month group with the label, year and count the backend sends', () => {
    expect(html).toContain('<b>Abr</b>');
    expect(html).toContain('<span>2026</span>');
    expect(html).toContain('<small>2 mov.</small>');
  });

  it('colors and signs the amount by the backend signed value, and names the type for screen readers', () => {
    expect(html).toContain('timeline-amount pos"><span class="sr-only">Aporte de </span>+US$ 100,00');
    expect(html).toContain('timeline-amount neg"><span class="sr-only">Retiro de </span>−US$ 10,00');
  });

  it('prints the ready-made time and detail texts', () => {
    expect(html).toContain('· 2 abr, 09:30');
    expect(html).toContain('$ 400.000 · TRM 4.000');
    expect(html).toContain('Retiró 10,00% de su saldo');
  });

  it('keeps one list item per movement tagged with the tone of its type', () => {
    expect(html.match(/<li class="timeline-item (pos|neg)">/g)).toEqual(['<li class="timeline-item pos">', '<li class="timeline-item neg">']);
  });
});

describe('MovementTimeline, a type the meta does not know', () => {
  it('takes the tone of the item from the sign of its amount instead of painting it as positive', () => {
    const unknown: MovementGroup[] = [{ mes: '2026-04', titulo: 'Abr', anio: '2026', conteo: '1 mov.', items: [row({ tipo: 'otro', monto_firmado: -5 })] }];
    expect(renderToStaticMarkup(<MovementTimeline groups={unknown} />)).toContain('timeline-item neg');
  });
});
