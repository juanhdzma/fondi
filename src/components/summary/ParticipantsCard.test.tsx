// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_META, S, type SummaryParticipant } from '../../state/state';
import { ParticipantsCard } from './ParticipantsCard';

const colors = { pos: '#0a0', neg: '#a00', muted: '#888' };
const person = (nombre: string, over: Partial<SummaryParticipant> = {}): SummaryParticipant => ({
  nombre, participacion_pct: 50, valor_actual: 500, valor_cop: 2000000, ganancia_pct: 10, ganancia_cop_pct: 5, ganancia_monto: 50, serie_ganancia: [0, 50], activo: true, ...over,
});
const show = (participants = [person('Ana'), person('Beto', { activo: false })], hidden = 0) =>
  render(<ParticipantsCard participants={participants} hiddenPercentage={hidden} colors={colors} />);
const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^Resaltar a ${name}`) });

beforeEach(() => { S.meta = { ...EMPTY_META, etiquetas_participante: { inactivo: 'inactivo', oculto: 'Oculto', activo: 'Activo' } }; });
afterEach(cleanup);

describe('ParticipantsCard', () => {
  it('lists the people, marks the inactive ones and the hidden remainder', () => {
    show([person('Ana'), person('Beto', { activo: false })], 12);
    expect(screen.getByText('inactivo').closest('.p-row')?.textContent).toContain('Beto');
    expect(document.querySelector('.p-row-hidden')?.textContent).toContain('12%');
    expect(document.querySelector('.p-row-hidden')?.textContent).toContain('Oculto');
    expect(document.querySelectorAll('.share-bar span')).toHaveLength(3);
  });

  it('says there is nobody to show instead of an empty list', () => {
    show([]);
    expect(screen.getByText('Sin participantes visibles')).toBeTruthy();
  });

  it('a mouse hover highlights one row and dims the others, and leaving restores them', () => {
    show();
    fireEvent.pointerEnter(row('Ana'), { pointerType: 'mouse' });
    expect(row('Ana').className).toContain('highlighted');
    expect(row('Beto').className).toContain('dimmed');
    fireEvent.pointerLeave(row('Ana'), { pointerType: 'mouse' });
    expect(row('Beto').className).not.toContain('dimmed');
  });

  it('a touch toggles the highlight and a tap anywhere else clears it', () => {
    show();
    fireEvent.pointerUp(row('Ana'), { pointerType: 'touch' });
    expect(row('Ana').getAttribute('aria-pressed')).toBe('true');
    fireEvent.pointerUp(row('Ana'), { pointerType: 'touch' });
    expect(row('Ana').getAttribute('aria-pressed')).toBe('false');
    fireEvent.pointerUp(row('Ana'), { pointerType: 'touch' });
    fireEvent.pointerDown(document.body);
    expect(row('Ana').getAttribute('aria-pressed')).toBe('false');
  });

  it('the keyboard (a click without pointer) toggles the highlight', () => {
    show();
    fireEvent.click(row('Beto'), { detail: 0 });
    expect(row('Beto').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(row('Beto'), { detail: 0 });
    expect(row('Beto').getAttribute('aria-pressed')).toBe('false');
  });

  it('focusing a row by keyboard highlights it without pressing it, so Enter presses it instead of clearing it', () => {
    show();
    row('Ana').focus();
    fireEvent.focus(row('Ana'));
    expect(row('Ana').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(row('Ana'), { detail: 0 });
    expect(row('Ana').getAttribute('aria-pressed')).toBe('true');
    expect(row('Ana').className).toContain('highlighted');
  });

  it('a click that comes from a pointer does not toggle twice', () => {
    show();
    fireEvent.click(row('Ana'), { detail: 1 });
    expect(row('Ana').getAttribute('aria-pressed')).toBe('false');
  });
});
