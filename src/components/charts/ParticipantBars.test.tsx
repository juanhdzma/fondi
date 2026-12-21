import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ParticipantBars } from './ParticipantBars';
import type { PeriodPoint } from './period-points';

const point = (over: Partial<PeriodPoint>): PeriodPoint => ({
  valor: 1100, invertido: 1000, inicio: '2026-03-01', etiqueta: 'mar 26', etiqueta_larga: 'marzo de 2026', etiqueta_actual: '', span_texto: '', periodo: 100,
  periodo_cop: 400000, periodo_pct: 10, aporte: 0, first: false, gap: false, actual: true, ts: 1, ...over,
});

const render = (points: PeriodPoint[]) => renderToStaticMarkup(<ParticipantBars name="Ana" period="month" points={points} />);

describe('ParticipantBars', () => {
  it('shows an empty state with no points', () => {
    expect(render([])).toContain('Sin historial');
  });

  it('makes both horizontally scrollable regions reachable with the keyboard', () => {
    const html = render([point({ first: true })]);
    expect(html).toContain('tabindex="0" role="region" aria-label="Aportado y valor por período, desplazable"');
    expect(html).toContain('tabindex="0" role="region" aria-label="Ganancia por período, desplazable"');
  });

  it('prints value and net contribution under each period, and the gain in both currencies', () => {
    const html = render([point({ first: true, aporte: 1000, periodo: 0, periodo_cop: 0 }), point({ ts: 2, etiqueta: 'abr 26', aporte: -200, periodo: -30, periodo_cop: -120000, span_texto: '2 meses' })]);
    expect(html).toContain('<b>US$ 1.100</b>');
    expect(html).toContain('+US$ 1.000');
    expect(html).toContain('−US$ 200');
    expect(html).toContain('<b class="neg">−US$ 30</b>');
    expect(html).toContain('<small class="cop neg">−$ 120,0k</small>');
    expect(html).toContain('<small class="span">2 meses</small>');
  });

  it('leaves a gap period and the first period without gain figures', () => {
    const html = render([point({ first: true }), point({ ts: 2, gap: true }), point({ ts: 3, periodo: 5, periodo_cop: 20000 })]);
    expect(html).toContain('bar-axis-item gap');
    expect(html.match(/class="cop /g)).toHaveLength(1);
  });

  it('describes the last period in one sentence for screen readers', () => {
    const html = render([point({})]);
    expect(html).toContain('En marzo de 2026 Ana tiene US$ 1.100,00 con US$ 1.000,00 aportado; el período ganó US$ 100,00 en dólares y ganó $ 400.000 en pesos.');
  });

  it('says the same amount the screen shows: 2,60 reads as 2,60, not as 3', () => {
    expect(render([point({ periodo: 2.6 })])).toContain('el período ganó US$ 2,60 en dólares');
    expect(render([point({ periodo: 0.4 })])).toContain('el período ganó US$ 0,40 en dólares');
  });

  it('does not read a peso loss as a gain and keeps the shown zero as no change', () => {
    expect(render([point({ periodo: 10, periodo_cop: -40000 })])).toContain('ganó US$ 10,00 en dólares y perdió $ 40.000 en pesos');
    expect(render([point({ periodo: -10, periodo_cop: 0.4 })])).toContain('perdió US$ 10,00 en dólares y no ganó ni perdió en pesos');
  });
});
