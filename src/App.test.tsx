// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { EMPTY_FUND, S } from './state/state';

const api = vi.hoisted(() => ({ fetchAll: vi.fn() }));
vi.mock('./api/backend', () => api);
vi.mock('./components/summary/Summary', () => ({ Summary: () => <p>vista resumen</p> }));
vi.mock('./components/movements/Movements', () => ({ Movements: () => <p>vista movimientos</p> }));
vi.mock('./components/admin/Admin', () => ({ Admin: ({ onRefresh }: { onRefresh: () => Promise<void> }) => <button onClick={() => onRefresh().catch(() => {})}>recargar</button> }));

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

  it('a failed reload after a good first load keeps the views mounted and only warns', async () => {
    api.fetchAll.mockResolvedValueOnce({ error: null, trm: Promise.resolve(null) }).mockResolvedValue({ error: 'boom', trm: Promise.resolve(null) });
    render(<App />);
    expect(await screen.findByText('vista resumen')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Admin' }));
    fireEvent.click(screen.getByRole('button', { name: 'recargar' }));
    expect((await screen.findAllByText(/No se pudo actualizar/)).length).toBe(3);
    expect(screen.getByText('vista resumen')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'recargar' })).toBeTruthy();
  });

  it('a superseded load is ignored: it neither shows an error nor reveals the views before the real load answers', async () => {
    let finish!: (value: unknown) => void;
    api.fetchAll
      .mockResolvedValueOnce({ error: 'boom', trm: Promise.resolve(null) })
      .mockResolvedValueOnce({ error: null, superseded: true, trm: Promise.resolve(null) })
      .mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<App />);
    expect((await screen.findAllByText('boom')).length).toBe(3);
    fireEvent.click(screen.getAllByRole('button', { name: 'Reintentar' })[0]);
    await waitFor(() => expect(api.fetchAll).toHaveBeenCalledTimes(2));

    expect(screen.queryByText('vista resumen')).toBeNull();
    finish({ error: null, trm: Promise.resolve(null) });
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
