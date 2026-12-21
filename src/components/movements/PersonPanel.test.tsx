import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_META, S, type ParticipantPanel, type PeriodPointData } from '../../state/state';
import { PersonPanel } from './PersonPanel';

const point = (over: Partial<PeriodPointData>): PeriodPointData => ({
  valor: 1100, invertido: 1000, inicio: '2026-03-01', etiqueta: 'mar 26', etiqueta_larga: 'marzo de 2026', etiqueta_actual: 'Marzo al 14',
  span_texto: '', periodo: 100, periodo_cop: 400000, periodo_pct: 10, aporte: 0, first: false, gap: false, actual: true, ...over,
});

const panel = (over: Partial<ParticipantPanel> = {}): ParticipantPanel => ({
  nombre: 'Ana', estado: 'activo', etiqueta_estado: 'Con saldo', resumen: '60% del fondo · 2 aportes · desde 2 mar 2026', aviso: null, participacion_pct: 60,
  lados: [
    { moneda: 'usd', arriba: 1100, puesto: 1000, ganancia: 100, ganancia_pct: 10, titulo: 'Hoy tiene, en dólares', etiqueta_puesto: 'Tiene puesto', etiqueta_ganancia: 'Va ganando' },
    { moneda: 'cop', arriba: 4400000, puesto: 4000000, ganancia: 400000, ganancia_pct: 10, titulo: 'Hoy tiene, en pesos', etiqueta_puesto: 'Tiene puesto', etiqueta_ganancia: 'Va ganando' },
  ],
  periodos: { week: [], month: [point({})], year: [] },
  ...over,
});

beforeEach(() => {
  S.meta = { ...EMPTY_META, periodos_grafica: [{ valor: 'week', etiqueta: 'Semana', en_curso: 'Semana en curso' }, { valor: 'month', etiqueta: 'Mes', en_curso: 'Mes en curso' }, { valor: 'year', etiqueta: 'Año', en_curso: 'Año en curso' }] };
});

const render = (data: ParticipantPanel, period: 'week' | 'month' | 'year' = 'month') =>
  renderToStaticMarkup(<PersonPanel panel={data} period={period} setPeriod={() => {}} />);

describe('PersonPanel', () => {
  it('shows the status label and the summary line exactly as the backend wrote them', () => {
    const html = render(panel());
    expect(html).toContain('person-status on">Con saldo</span>');
    expect(html).toContain('<span>60% del fondo · 2 aportes · desde 2 mar 2026</span>');
  });

  it('prints each side with its title, labels and signed gain', () => {
    const html = render(panel());
    expect(html).toContain('<h3>Hoy tiene, en dólares</h3><b>US$ 1.100</b>');
    expect(html).toContain('<dt>Va ganando</dt><dd class="pos">+US$ 100 · +10,00%</dd>');
    expect(html).toContain('<h3>Hoy tiene, en pesos</h3><b>$ 4.400.000</b>');
  });

  it('shows the period in course, its labelled stats and one tab per grain with the active one selected', () => {
    const html = render(panel());
    expect(html).toContain('<b>Marzo al 14</b>');
    expect(html).toContain('<dt>Ganancia USD</dt><dd class="pos">+US$ 100,00</dd>');
    expect(html.match(/role="tab"/g)).toHaveLength(3);
    expect(html).toMatch(/id="period-tab-month"[^>]*aria-selected="true"[^>]*tabindex="0"/);
    expect(html).toMatch(/id="period-tab-week"[^>]*aria-selected="false"[^>]*tabindex="-1"/);
  });

  it('says there is no valuation yet when the grain has no current period', () => {
    const html = render(panel(), 'week');
    expect(html).toContain('<b>Semana en curso</b>');
    expect(html).toContain('Todavía no hay valuaciones en este período.');
  });

  it('shows the backend notice for a new participant and hides the figures and charts', () => {
    const html = render(panel({ estado: 'nuevo', aviso: { titulo: 'Todavía no ha aportado.', detalle: 'Sus cifras aparecerán después del primer aporte.' } }));
    expect(html).toContain('<b>Todavía no ha aportado.</b> Sus cifras aparecerán después del primer aporte.');
    expect(html).not.toContain('person-figs');
    expect(html).not.toContain('role="tablist"');
  });
});
