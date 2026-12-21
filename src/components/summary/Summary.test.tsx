import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_HERO_RANGE, EMPTY_META, EMPTY_SUMMARY, S, type FundSummary } from '../../state/state';
import { Summary } from './Summary';

const summary: FundSummary = {
  ...EMPTY_SUMMARY, tiene_valuacion: true, valor_total: 1100, valor_cop: 4400000, precio_cuota: 1.1, aportado: 1000, ganancia: 100, ganancia_pct: 10,
  ganancia_cop: 400000, ganancia_cop_pct: 10, series: { aportado: [1000], ganancia: [0, 100], ganancia_cop: [0, 400000], precio_cuota: [1, 1.1] },
  participantes: [{ nombre: 'Ana', participacion_pct: 60, valor_actual: 660, valor_cop: 2640000, ganancia_pct: 10, ganancia_cop_pct: 10, ganancia_monto: 60, serie_ganancia: [0, 60], activo: true }],
  oculto_pct: 40, pasos: [],
};

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: {} });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#123456' }));
  S.trm = 4000;
  S.meta = { ...EMPTY_META, rango_hero_defecto: '1M', rangos_hero: [
    { valor: '1M', nombre: '1 mes', corto: '1M', etiqueta: '1 mes', frase: 'En el último mes' },
    { valor: 'todo', nombre: 'Todo', corto: 'Todo', etiqueta: 'todo el período', frase: 'Desde el inicio' },
  ] };
  S.resumen = summary;
  S.hero = {
    '1M': { ...EMPTY_HERO_RANGE, cambio_pct: 5, cambio_cop_pct: 6, puntos: [
      { fecha: '2026-03-01', eje: '2026-03-01', ganancia_periodo: 0, cambio_pct: null },
      { fecha: '2026-03-10', eje: '2026-03-10', ganancia_periodo: 100, cambio_pct: 5 },
    ], spots: { usd: { min: 1000, max: 1200, at: 50 }, cop: null, trm: null } },
  };
});

afterEach(() => vi.unstubAllGlobals());

const render = (props: Partial<Parameters<typeof Summary>[0]> = {}) =>
  renderToStaticMarkup(<Summary loading={false} trmCached={false} onGoAdmin={() => {}} {...props} />);

describe('Summary', () => {
  it('shows a skeleton while loading', () => {
    const html = render({ loading: true });
    expect(html).toContain('aria-busy');
    expect(html).toMatch(/role="status"[^>]*aria-label="Cargando resumen"|aria-label="Cargando resumen"[^>]*role="status"/);
  });

  it('guides the setup when there is no valuation yet, marking the steps the backend reports as done', () => {
    S.resumen = { ...EMPTY_SUMMARY, titulo_pasos: 'Configura el fondo en 3 pasos', pasos: [
      { etiqueta: 'Agregar participantes', hecho: true },
      { etiqueta: 'Registrar los primeros aportes', hecho: false },
      { etiqueta: 'Registrar el valor del fondo', hecho: false },
    ] };
    const html = render();
    expect(html).toContain('Configura el fondo en 3 pasos');
    expect(html).toMatch(/class="done"><span class="setup-dot"[^>]*>.*?<\/span><span>Agregar participantes/);
    expect(html).toMatch(/class="next"><span class="setup-dot"[^>]*>2<\/span><span>Registrar los primeros aportes/);
  });

  it('names each range pill starting with its visible text so voice control can say it', () => {
    const html = render();
    expect(html).toContain('aria-label="1M: 1 mes, rendimiento +5');
  });

  it('prints the fund tiles and the totals with their signs', () => {
    const html = render();
    expect(html).toContain('Valor en dólares');
    expect(html).toContain('Aportado');
    expect(html).toContain('US$ 1.000');
    expect(html).toContain('+US$ 100');
    expect(html).toContain('+$ 400.000');
    expect(html).toContain('US$ 1,1000');
  });

  it('explains the period gain of the selected range with the backend phrase', () => {
    const html = render();
    expect(html).toContain('En el último mes el fondo');
    expect(html).toContain('ganó US$ 100');
    expect(html).toContain('(+5,00%)');
  });

  it('flags the rate as an estimate when the backend had none to use', () => {
    S.resumen = { ...summary, trm_origen: 'ninguna' };
    const html = render();
    expect(html).toContain('TRM estimada');
    expect(html).not.toContain('4.000');
  });

  it('shows the rate the figures were computed with, not the browser fallback, when it comes from the last valuation', () => {
    S.trm = null;
    S.resumen = { ...summary, trm: 4200, trm_origen: 'valuacion' };
    const html = render();
    expect(html).toContain('TRM de la última valuación');
    expect(html).toContain('$ 4.200');
    expect(html).not.toContain('$ 4.000');
  });

  it('lists each visible participant with their share and a hidden remainder', () => {
    const html = render();
    expect(html).toContain('Resaltar a Ana, 60% del fondo');
    expect(html).toContain('p-row p-row-hidden"><span class="p-share">40%</span>');
  });

  it('tells there are no visible participants instead of an empty list', () => {
    S.resumen = { ...summary, participantes: [], oculto_pct: 0 };
    expect(render()).toContain('Sin participantes visibles');
  });
});
