// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAdminActions } from './useAdminActions';

afterEach(cleanup);

const mount = (onRefresh = vi.fn(async () => {})) => renderHook(() => useAdminActions(onRefresh));

describe('useAdminActions statuses', () => {
  it('shows the message of the backend once the write was saved and the data reloaded', async () => {
    const { result } = mount();
    await act(() => result.current.mutate('movement', 'Guardando...', async () => ({ ok: true, message: 'Aporte guardado' })));
    expect(result.current.statuses.movement).toEqual({ message: 'Aporte guardado', tone: 'ok' });
  });

  it('shows the pending text while the request is in flight', async () => {
    const { result } = mount();
    let release!: () => void;
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.mutate('fund', 'Guardando...', () => new Promise(resolve => {
        release = () => resolve({ ok: true, message: 'listo' });
      }));
    });
    expect(result.current.statuses.fund).toEqual({ message: 'Guardando...', tone: '' });
    expect(result.current.busy).toBe('fund');
    release();
    await act(() => pending);
    expect(result.current.busy).toBe('');
  });

  it('says the write is saved when only the reload failed, instead of reporting a failed save', async () => {
    const { result } = mount(vi.fn(async () => { throw new Error('red caída'); }));
    await act(() => result.current.mutate('movement', '', async () => ({ ok: true, message: 'Aporte guardado' })));
    expect(result.current.statuses.movement).toEqual({
      message: 'Se guardó, pero no pude recargar los datos; recarga la página', tone: 'err',
    });
  });

  it('shows the error of a rejected write and does not reload', async () => {
    const onRefresh = vi.fn(async () => {});
    const { result } = mount(onRefresh);
    await act(() => result.current.mutate('movement', '', async () => { throw new Error('Clave incorrecta'); }));
    expect(result.current.statuses.movement).toEqual({ message: 'Clave incorrecta', tone: 'err' });
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('clearError removes an error but leaves a success message alone', () => {
    const { result } = mount();
    act(() => result.current.status('movement', 'Falta el monto', 'err'));
    act(() => result.current.status('fund', 'Valuación guardada', 'ok'));
    act(() => { result.current.clearError('movement'); result.current.clearError('fund'); });
    expect(result.current.statuses.movement).toEqual({ message: '', tone: '' });
    expect(result.current.statuses.fund).toEqual({ message: 'Valuación guardada', tone: 'ok' });
  });
});
