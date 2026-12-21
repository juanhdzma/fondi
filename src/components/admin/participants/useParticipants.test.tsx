// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { S, type Participant } from '../../../state/state';
import { useAdminActions } from '../shared/useAdminActions';
import { useParticipants } from './useParticipants';

const api = vi.hoisted(() => ({ postParticipante: vi.fn(async (_payload: unknown, _key: string) => ({ ok: true, message: 'listo' })) }));
vi.mock('../../../api/backend', () => api);

const person = (nombre: string, over: Partial<Participant> = {}): Participant => ({
  nombre, activo: true, oculto: false, elegible: true, cuotas: 0, valor_actual: 0, posicion: 0, retiro_total: null, ...over,
});

const mount = () => renderHook(() => {
  const actions = useAdminActions(async () => {});
  return { actions, state: useParticipants(actions, 'key') };
});

beforeEach(() => {
  S.participantes = [person('Ana'), person('Beto', { oculto: true }), person('Cata', { activo: false })];
  api.postParticipante.mockClear();
});
afterEach(cleanup);

describe('useParticipants', () => {
  it('lists only the active people, hidden ones included', () => {
    expect(mount().result.current.state.active.map(p => p.nombre)).toEqual(['Ana', 'Beto']);
  });

  it('adds the trimmed name and clears the field', async () => {
    const { result } = mount();
    act(() => result.current.state.setNewName('  Dora  '));
    await act(() => result.current.state.add());
    expect(api.postParticipante).toHaveBeenCalledWith({ nombre: 'Dora', accion: 'agregar' }, 'key');
    expect(result.current.state.newName).toBe('');
  });

  it('refuses a blank name without calling the backend', async () => {
    const { result } = mount();
    act(() => result.current.state.setNewName('   '));
    await act(() => result.current.state.add());
    expect(api.postParticipante).not.toHaveBeenCalled();
    expect(result.current.actions.statuses.participants).toEqual({ message: 'Ingresa un nombre', tone: 'err' });
  });

  it('hides a visible person and shows a hidden one again', async () => {
    const { result } = mount();
    await act(() => result.current.state.toggleVisibility(S.participantes[0]));
    await act(() => result.current.state.toggleVisibility(S.participantes[1]));
    expect(api.postParticipante.mock.calls.map(call => call[0])).toEqual([
      { nombre: 'Ana', accion: 'ocultar' },
      { nombre: 'Beto', accion: 'mostrar' },
    ]);
  });

  it('removes the person that was confirmed, not a later selection', async () => {
    const { result } = mount();
    act(() => result.current.state.setRemoveName('Ana'));
    await act(() => result.current.state.remove());
    expect(api.postParticipante).toHaveBeenCalledWith({ nombre: 'Ana', accion: 'quitar' }, 'key');
    expect(result.current.state.removeName).toBe('');
  });
});

describe('useParticipants, error clearing', () => {
  it('drops the "Ingresa un nombre" error as soon as the name is edited', async () => {
    const { result } = mount();
    await act(() => result.current.state.add());
    expect(result.current.actions.statuses.participants?.tone).toBe('err');
    act(() => result.current.state.setNewName('D'));
    expect(result.current.actions.statuses.participants?.message ?? '').toBe('');
  });
});
