// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAdminActions } from '../shared/useAdminActions';
import { useImport } from './useImport';

const api = vi.hoisted(() => ({ postImportXlsx: vi.fn(async () => ({ ok: true, message: 'Importación completada' })) }));
vi.mock('../../../api/backend', () => api);

const mount = () => {
  const onRefresh = vi.fn(async () => {});
  const hook = renderHook(() => {
    const actions = useAdminActions(onRefresh);
    return { actions, state: useImport(actions, 'key') };
  });
  return { ...hook, onRefresh };
};
const xlsx = () => new File(['x'], 'fondi.xlsx');

beforeEach(() => api.postImportXlsx.mockClear());
afterEach(cleanup);

describe('useImport', () => {
  it('asks for confirmation as soon as a file is chosen, before anything is sent', () => {
    const { result } = mount();
    act(() => result.current.state.choose(xlsx()));
    expect(result.current.state.confirming).toBe(true);
    expect(api.postImportXlsx).not.toHaveBeenCalled();
  });

  it('does not ask for anything when the file picker is cancelled', () => {
    const { result } = mount();
    act(() => result.current.state.choose(null));
    expect(result.current.state.confirming).toBe(false);
  });

  it('closes the confirmation, sends the chosen file with the key, reloads and forgets the file', async () => {
    const { result, onRefresh } = mount();
    const file = xlsx();
    act(() => result.current.state.choose(file));
    await act(() => result.current.state.run());
    expect(result.current.state.confirming).toBe(false);
    expect(api.postImportXlsx).toHaveBeenCalledWith(file, 'key');
    expect(onRefresh).toHaveBeenCalled();
    expect(result.current.state.file).toBeNull();
  });

  it('keeps the file when the import fails so the person can retry', async () => {
    api.postImportXlsx.mockRejectedValueOnce(new Error('Archivo xlsx inválido'));
    const { result } = mount();
    const file = xlsx();
    act(() => result.current.state.choose(file));
    await act(() => result.current.state.run());
    expect(result.current.state.file).toBe(file);
    expect(result.current.actions.statuses.import).toEqual({ message: 'Archivo xlsx inválido', tone: 'err' });
  });

  it('opens the picker instead of the confirmation, even when a file is already chosen', () => {
    const { result } = mount();
    act(() => result.current.state.choose(xlsx()));
    act(() => result.current.state.setConfirming(false));
    const input = { click: vi.fn(), value: 'fondi.xlsx' };
    (result.current.state.inputRef as { current: unknown }).current = input;
    act(() => result.current.state.request());
    expect(input.click).toHaveBeenCalled();
    expect(input.value).toBe('');
    expect(result.current.state.confirming).toBe(false);
  });

  it('lets the person pick a different file after a failed import', async () => {
    api.postImportXlsx.mockRejectedValueOnce(new Error('Archivo xlsx inválido'));
    const { result } = mount();
    act(() => result.current.state.choose(xlsx()));
    await act(() => result.current.state.run());
    const other = new File(['y'], 'otro.xlsx');
    act(() => result.current.state.choose(other));
    await act(() => result.current.state.run());
    expect(api.postImportXlsx).toHaveBeenLastCalledWith(other, 'key');
  });

  it('never sends anything when run is called without a file', async () => {
    const { result } = mount();
    await act(() => result.current.state.run());
    expect(api.postImportXlsx).not.toHaveBeenCalled();
  });
});
