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
    items: [{ id: 1, fecha: '2026-04-02', persona: 'Ana', tipo: 'aporte', monto_firmado: 100, etiqueta_tipo: 'Aporte', cuando: '2 abr', detalle: 'detalle' }],
  }],
  vacio: null,
};

beforeEach(() => {
  S.meta = {
    ...EMPTY_META,
    tipos: [{ valor: 'aporte', etiqueta: 'Aporte', etiqueta_filtro: 'Aportes', requiere_conversion: true, permite_retiro_total: false, tono: 'pos' as const }],
    filtro_tipos_todos: { valor: 'all', etiqueta: 'Todos' },
    filtro_personas_todos: { valor: '', etiqueta: 'Todas las personas' },
    etiquetas_participante: { inactivo: 'inactivo', oculto: 'Oculto', activo: 'Activo' },
    periodos_movimientos: [{ valor: 'todo', etiqueta: 'Todo el historial' }, { valor: '30d', etiqueta: 'Últimos 30 días' }],
    periodo_movimientos_defecto: 'todo',
    nombre_max: 80,
    idempotencia_reuso_s: 540,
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

  it('offers a retry when the very first load fails and loads again when it is pressed', async () => {
    api.fetchMovementsView.mockRejectedValueOnce(new Error('El servidor no respondió')).mockResolvedValue(VIEW);
    render(<Movements loading={false} revision={0} active />);

    expect((await screen.findByRole('alert')).textContent).toContain('El servidor no respondió');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    await screen.findByText('Abr');
    expect(api.fetchMovementsView).toHaveBeenCalledTimes(2);
  });

  it('shows why the person panel did not open', async () => {
    api.fetchMovementsView.mockResolvedValue(VIEW);
    api.fetchParticipantPanel.mockRejectedValue(new Error('Ana no es un participante conocido'));
    render(<Movements loading={false} revision={0} active />);
    fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('Ana no es un participante conocido');
  });

  it('shows the loading card while the panel of the newly picked person is on its way, not the previous one or nothing', async () => {
    const VIEW2 = { ...VIEW, participantes: [{ nombre: 'Ana', activo: true }, { nombre: 'Beto', activo: true }] };
    S.meta = { ...S.meta, periodos_grafica: [{ valor: 'month', etiqueta: 'Mes', en_curso: 'Mes en curso' }], periodo_grafica_defecto: 'month' };
    api.fetchMovementsView.mockResolvedValue(VIEW2);
    api.fetchParticipantPanel.mockResolvedValueOnce({ nombre: 'Ana', estado: 'activo', etiqueta_estado: 'Con saldo', resumen: 'resumen', aviso: null, participacion_pct: 100, lados: [], periodos: { week: [], month: [], year: [] } }).mockReturnValueOnce(new Promise(() => {}));
    render(<Movements loading={false} revision={0} active />);
    fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
    await waitFor(() => expect(api.fetchParticipantPanel).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: /Beto/ }));
    expect(await screen.findByRole('status', { name: 'Cargando participante' })).toBeTruthy();
  });

  it('shows the empty sentence the backend chose for the filters in use', async () => {
    api.fetchMovementsView.mockResolvedValue({ ...VIEW, grupos: [], vacio: { titulo: 'Sin movimientos', texto: 'Ningún movimiento coincide con los filtros.' } });
    render(<Movements loading={false} revision={0} active />);
    expect(await screen.findByText('Ningún movimiento coincide con los filtros.')).toBeTruthy();
  });

  it('limits the search box to the length the backend accepts', async () => {
    api.fetchMovementsView.mockResolvedValue(VIEW);
    render(<Movements loading={false} revision={0} active />);
    await screen.findByText('Abr');
    expect(screen.getByRole('searchbox').getAttribute('maxlength')).toBe('80');
  });

  it('labels the all-people chip with the backend label and marks the list busy while refetching', async () => {
    let finish: (view: MovementsView) => void = () => {};
    api.fetchMovementsView.mockResolvedValueOnce(VIEW).mockReturnValueOnce(new Promise<MovementsView>(resolve => { finish = resolve; }));
    render(<Movements loading={false} revision={0} active />);
    await screen.findByText('Abr');
    expect(document.querySelector('.person-chip')?.textContent).toBe('Todas las personas');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana' } });
    await waitFor(() => expect(document.querySelector('.mov-timeline')?.getAttribute('aria-busy')).toBe('true'));
    finish(VIEW);
    await waitFor(() => expect(document.querySelector('.mov-timeline')?.getAttribute('aria-busy')).toBe('false'));
  });
});

describe('Movements, failing refetch after changing the filter', () => {
  it('does not show the timeline of the previous filter under the new one and keeps the chips', async () => {
    api.fetchMovementsView.mockResolvedValueOnce(VIEW).mockRejectedValueOnce(new Error('sin red'));
    render(<Movements loading={false} revision={0} active />);
    await screen.findByText('Abr');
    fireEvent.click(screen.getByRole('button', { name: 'Aportes' }));
    expect((await screen.findAllByText('sin red')).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByText('Abr')).toBeNull());
    expect(screen.getByRole('button', { name: /Ana/ })).toBeTruthy();
  });
});

describe('Movements, a selected person who stops being listed', () => {
  it('goes back to everyone and asks for everyone instead of keeping a filter nobody can see', async () => {
    const without = { ...VIEW, participantes: [{ nombre: 'Beto', activo: true }] };
    api.fetchMovementsView.mockResolvedValueOnce(VIEW).mockResolvedValue(without);
    api.fetchParticipantPanel.mockResolvedValue(null);
    const { rerender } = render(<Movements loading={false} revision={0} active />);
    fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
    await waitFor(() => expect(api.fetchMovementsView).toHaveBeenLastCalledWith(expect.objectContaining({ person: 'Ana' }), expect.anything()));
    rerender(<Movements loading={false} revision={1} active />);
    await waitFor(() => expect(api.fetchMovementsView).toHaveBeenLastCalledWith(expect.objectContaining({ person: '' }), expect.anything()));
    expect(screen.getByRole('button', { name: /Todas las personas/ }).getAttribute('aria-pressed')).toBe('true');
  });
});
