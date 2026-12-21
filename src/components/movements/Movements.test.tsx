// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_META, S, type MovementsView } from '../../state/state';
import { Movements } from './Movements';

const api = vi.hoisted(() => ({ fetchMovementsView: vi.fn(), fetchParticipantPanel: vi.fn() }));
vi.mock('../../api/backend', () => api);

const VIEW: MovementsView = {
  participantes: [{ nombre: 'Ana', activo: true }],
  grupos: [{
    mes: '2026-04', titulo: 'Abr', anio: '2026', conteo: '1 mov.',
    items: [{ id: 1, fecha: '2026-04-02', persona: 'Ana', tipo: 'aporte', monto: 100, monto_firmado: 100, etiqueta_tipo: 'Aporte', cuando: '2 abr', detalle: 'detalle' }],
  }],
};

beforeEach(() => {
  S.meta = {
    ...EMPTY_META,
    tipos: [{ valor: 'aporte', etiqueta: 'Aporte', etiqueta_filtro: 'Aportes', requiere_conversion: true, permite_retiro_total: false }],
    filtro_tipos_todos: { valor: 'all', etiqueta: 'Todos' },
    periodos_movimientos: [['todo', 'Todo el historial'], ['30d', 'Últimos 30 días']],
    periodo_movimientos_defecto: 'todo',
    busqueda_max: 80,
  };
  api.fetchMovementsView.mockReset();
  api.fetchParticipantPanel.mockReset();
});
afterEach(cleanup);

describe('Movements', () => {
  it('sends nothing for the filters left at their defaults, so the backend decides them', async () => {
    api.fetchMovementsView.mockResolvedValue(VIEW);
    render(<Movements loading={false} revision={0} active />);
    await screen.findByText('Abr');
    expect(api.fetchMovementsView).toHaveBeenCalledWith({ person: '', type: '', query: '', period: '' }, expect.any(AbortSignal));
  });

  it('does not fetch while its tab is hidden and loads as soon as it is shown', async () => {
    api.fetchMovementsView.mockResolvedValue(VIEW);
    const { rerender } = render(<Movements loading={false} revision={0} active={false} />);
    rerender(<Movements loading={false} revision={1} active={false} />);
    expect(api.fetchMovementsView).not.toHaveBeenCalled();
    rerender(<Movements loading={false} revision={1} active />);
    await screen.findByText('Abr');
    expect(api.fetchMovementsView).toHaveBeenCalledTimes(1);
  });

  it('keeps the last list and says the refresh failed instead of passing it off as the new answer', async () => {
    api.fetchMovementsView.mockResolvedValueOnce(VIEW).mockRejectedValueOnce(new Error('El servidor respondió con error 500'));
    const { rerender } = render(<Movements loading={false} revision={0} active />);
    await screen.findByText('Abr');

    rerender(<Movements loading={false} revision={1} active />);

    expect((await screen.findByRole('alert')).textContent).toContain('El servidor respondió con error 500');
    expect(screen.getByText('Abr')).toBeTruthy();
  });

  it('retries from the error notice', async () => {
    api.fetchMovementsView.mockResolvedValueOnce(VIEW).mockRejectedValueOnce(new Error('falló')).mockResolvedValue(VIEW);
    const { rerender } = render(<Movements loading={false} revision={0} active />);
    await screen.findByText('Abr');
    rerender(<Movements loading={false} revision={1} active />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('shows why the person panel did not open', async () => {
    api.fetchMovementsView.mockResolvedValue(VIEW);
    api.fetchParticipantPanel.mockRejectedValue(new Error('Ana no es un participante conocido'));
    render(<Movements loading={false} revision={0} active />);
    fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('Ana no es un participante conocido');
  });
});
