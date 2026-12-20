import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MovementGroup, MovementRow } from '../../state/state';
import { MovementTimeline } from './MovementTimeline';

const row = (over: Partial<MovementRow>): MovementRow => ({
  fecha: '2026-04-02T09:30', persona: 'Ana', tipo: 'aporte', monto: 100, monto_firmado: 100, monto_cop: 400000, trm_dia: 4000,
  saldo_pct: null, etiqueta_tipo: 'Aporte', cuando: '2 abr, 09:30', detalle: '$ 400.000 · TRM 4.000', ...over,
});

const groups: MovementGroup[] = [
  { mes: '2026-04', titulo: 'Abr', anio: '2026', conteo: '2 mov.', items: [
    row({}),
    row({ tipo: 'retiro', monto: 10, monto_firmado: -10, saldo_pct: 10, etiqueta_tipo: 'Retiro', detalle: 'Retiró 10,00% de su saldo', cuando: '1 abr' }),
  ] },
];

describe('MovementTimeline', () => {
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

  it('keeps one list item per movement tagged with its type', () => {
    expect(html.match(/<li class="timeline-item (aporte|retiro)">/g)).toEqual(['<li class="timeline-item aporte">', '<li class="timeline-item retiro">']);
  });
});
