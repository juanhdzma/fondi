// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { EMPTY_FUND, S } from './state/state';

const api = vi.hoisted(() => ({ fetchAll: vi.fn() }));
vi.mock('./api/backend', () => api);
vi.mock('./components/summary/Summary', () => ({ Summary: () => <p>vista resumen</p> }));
vi.mock('./components/movements/Movements', () => ({ Movements: () => <p>vista movimientos</p> }));
vi.mock('./components/admin/Admin', () => ({ Admin: () => <p>vista admin</p> }));

beforeEach(() => {
  S.fondo = EMPTY_FUND;
  api.fetchAll.mockReset();
  document.documentElement.removeAttribute('data-theme');
});
afterEach(cleanup);

const panel = (name: string) => document.getElementById(`tab-${name}`)!;

describe('App', () => {
  it('loads once on mount and shows the three views with only the active one visible', async () => {
    api.fetchAll.mockResolvedValue({ error: null, trm: Promise.resolve(null) });
    render(<App />);
    await waitFor(() => expect(screen.getByText('vista resumen')).toBeTruthy());
    expect(api.fetchAll).toHaveBeenCalledTimes(1);
    expect(panel('resumen').hidden).toBe(false);
    expect(panel('movimientos').hidden).toBe(true);
    fireEvent.click(screen.getByRole('tab', { name: 'Admin' }));
    expect(panel('admin').hidden).toBe(false);
    expect(panel('resumen').hidden).toBe(true);
  });

  it('with an error and nothing loaded it replaces every view by the error and retries from it', async () => {
    api.fetchAll.mockResolvedValueOnce({ error: 'No pude conectar con el servidor; revisa tu conexión.', trm: Promise.resolve(null) }).mockResolvedValue({ error: null, trm: Promise.resolve(null) });
    render(<App />);
    expect((await screen.findAllByText('No pude conectar con el servidor; revisa tu conexión.')).length).toBe(3);
    expect(screen.queryByText('vista resumen')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reintentar' })[0]);
    await waitFor(() => expect(screen.getByText('vista resumen')).toBeTruthy());
    expect(api.fetchAll).toHaveBeenCalledTimes(2);
  });

  it('with an error but data already loaded it keeps the views and only warns', async () => {
    S.fondo = { ultima: { valor_total: 10 }, fecha_minima: null, frescura: null };
    api.fetchAll.mockResolvedValue({ error: 'boom', trm: Promise.resolve(null) });
    render(<App />);
    expect(await screen.findByText('vista resumen')).toBeTruthy();
    expect(screen.getAllByText(/No se pudo actualizar/).length).toBe(3);
  });

  it('the theme buttons switch the theme and report which one is on', async () => {
    api.fetchAll.mockResolvedValue({ error: null, trm: Promise.resolve(null) });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Tema claro' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(screen.getByRole('button', { name: 'Tema claro' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Tema oscuro' }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Tema oscuro' }).getAttribute('aria-pressed')).toBe('true');
  });
});
