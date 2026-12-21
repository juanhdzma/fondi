import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_FUND, S } from '../../state/state';
import { PageHeading } from './PageHeading';
import { EmptyState } from './States';

beforeEach(() => { S.fondo = EMPTY_FUND; });

describe('PageHeading', () => {
  it('shows the freshness sentence the backend wrote and marks it stale only when the backend says so', () => {
    S.fondo = { ultima: { valor_total: 1 }, fecha_minima: null, frescura: { texto: 'Actualizado hace 3 días · última valuación 2 mar', obsoleta: false } };
    expect(renderToStaticMarkup(<PageHeading title="Resumen" />)).toContain('<div class="page-freshness">Actualizado hace 3 días · última valuación 2 mar</div>');
    S.fondo = { ultima: S.fondo.ultima, fecha_minima: null, frescura: { texto: 'Actualizado hace 9 días', obsoleta: true } };
    expect(renderToStaticMarkup(<PageHeading title="Resumen" />)).toContain('page-freshness stale');
  });

  it('shows no freshness line before the first valuation', () => {
    expect(renderToStaticMarkup(<PageHeading title="Resumen" />)).not.toContain('page-freshness');
  });

  it('renders the title and any action children', () => {
    expect(renderToStaticMarkup(<PageHeading title="Movimientos"><button>Ir</button></PageHeading>)).toMatch(/<h1>Movimientos<\/h1>.*<button>Ir<\/button>/);
  });
});

describe('EmptyState', () => {
  it('renders the title and, only when given, the text', () => {
    expect(renderToStaticMarkup(<EmptyState title="Sin datos" />)).toBe('<div class="empty"><div class="empty-title">Sin datos</div></div>');
    expect(renderToStaticMarkup(<EmptyState title="Sin datos" text="Vuelve luego" />)).toContain('<p class="empty-text">Vuelve luego</p>');
  });
});
