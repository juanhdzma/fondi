// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_HERO_RANGE, EMPTY_META, EMPTY_SUMMARY, S } from '../../state/state';
import type { HeroPoint } from '../charts/hero-series';
import { Summary } from './Summary';

vi.mock('../charts/HeroChart', () => ({
  HeroChart: ({ points, onHover }: { points: HeroPoint[]; onHover: (point: HeroPoint | null, byKeyboard?: boolean) => void }) => (
    <>
      <button type="button" onClick={() => onHover(points[1])}>tocar punto</button>
      <button type="button" onClick={() => onHover(points[1], true)}>recorrer con teclado</button>
    </>
  ),
}));

const range = (gain: number) => ({
  ...EMPTY_HERO_RANGE,
  puntos: [
    { fecha: '2026-03-01', eje: '2026-03-01', ganancia_periodo: 0, cambio_pct: null },
    { fecha: '2026-03-10', eje: '2026-03-10', ganancia_periodo: gain, cambio_pct: 5 },
  ],
});

beforeEach(() => {
  S.trm = 4000;
  S.trmReal = true;
  S.meta = { ...EMPTY_META, rango_hero_defecto: '1M', rangos_hero: [
    { valor: '1M', nombre: '1 mes', corto: '1M', etiqueta: '1 mes', frase: 'En el último mes' },
    { valor: 'todo', nombre: 'Todo', corto: 'Todo', etiqueta: 'todo el período', frase: 'Desde el inicio' },
  ] };
  S.resumen = { ...EMPTY_SUMMARY, tiene_valuacion: true, valor_total: 1100, valor_cop: 4400000, precio_cuota: 1.1 };
  S.hero = { '1M': range(100), todo: range(300) };
});
afterEach(cleanup);

const story = () => document.querySelector('.hero-story')!.textContent ?? '';
const view = () => <Summary loading={false} trmCached={false} onGoAdmin={() => {}} />;

describe('Summary hero hover', () => {
  it('describes the touched point and goes back to the period sentence when the range changes', () => {
    render(view());
    expect(story()).toContain('En el último mes el fondo ganó US$ 100');
    fireEvent.click(screen.getByText('tocar punto'));
    expect(story()).toContain('Al 10 mar el fondo iba ganando');
    fireEvent.click(screen.getByRole('button', { name: /^Todo/ }));
    expect(story()).toContain('Desde el inicio el fondo ganó US$ 300');
  });

  it('announces the sentence to screen readers only while the person browses with the keyboard', () => {
    render(view());
    const live = () => document.querySelector('.hero-story')!.getAttribute('aria-live');
    expect(live()).toBe('off');
    fireEvent.click(screen.getByText('tocar punto'));
    expect(live()).toBe('off');
    fireEvent.click(screen.getByText('recorrer con teclado'));
    expect(live()).toBe('polite');
  });

  it('forgets the touched point when a refresh brings new points for the same range', () => {
    const { rerender } = render(view());
    fireEvent.click(screen.getByText('tocar punto'));
    expect(story()).toContain('Al 10 mar');
    S.hero = { '1M': range(150), todo: range(300) };
    act(() => rerender(view()));
    expect(story()).toContain('En el último mes el fondo ganó US$ 150');
  });
});
