import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { useAdminActions, type AdminActions } from './useAdminActions';

function mountActions(onRefresh = vi.fn(async () => {})) {
  let actions!: AdminActions;
  function Probe() {
    actions = useAdminActions(onRefresh);
    return null;
  }
  renderToStaticMarkup(<Probe />);
  return { actions, onRefresh };
}

describe('useAdminActions', () => {
  it('ignores a second write started before the first one finished', async () => {
    const { actions } = mountActions();
    let release!: () => void;
    const first = vi.fn(() => new Promise<void>(resolve => { release = resolve; }));
    const second = vi.fn(async () => {});

    const running = actions.run('movement', first);
    await actions.run('fund', second);
    release();
    await running;

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('lets the next write through once the previous one is done', async () => {
    const { actions } = mountActions();
    const action = vi.fn(async () => {});
    await actions.run('movement', action);
    await actions.run('movement', action);
    expect(action).toHaveBeenCalledTimes(2);
  });

  it('releases the guard even when the action throws', async () => {
    const { actions } = mountActions();
    await expect(actions.run('movement', async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    const next = vi.fn(async () => {});
    await actions.run('movement', next);
    expect(next).toHaveBeenCalled();
  });

  it('reloads the data after a successful write and reports the backend message', async () => {
    const { actions, onRefresh } = mountActions();
    const done = vi.fn();
    await actions.mutate('movement', 'Guardando...', async () => ({ ok: true, message: 'Aporte guardado' }), done);
    expect(done).toHaveBeenCalled();
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('does not reload when the write fails', async () => {
    const { actions, onRefresh } = mountActions();
    await actions.mutate('movement', 'Guardando...', async () => { throw new Error('Monto inválido'); });
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
