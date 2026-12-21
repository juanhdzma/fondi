// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDebounced } from './useDebounced';
import { useRemote } from './useRemote';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useRemote', () => {
  it('drops the answer of a request that was superseded, even if it arrives last', async () => {
    const resolvers: Array<(value: string) => void> = [];
    const load = vi.fn((signal: AbortSignal) => new Promise<string>((resolve, reject) => {
      resolvers.push(resolve);
      signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const { result, rerender } = renderHook(({ filter }) => useRemote(load, [filter]), { initialProps: { filter: 'a' } });
    rerender({ filter: 'b' });
    await act(async () => {
      resolvers[1]('respuesta b');
      resolvers[0]('respuesta a');
    });
    expect(result.current.data).toBe('respuesta b');
    expect(result.current.error).toBe('');
  });

  it('ignores the failure of a request that was already superseded', async () => {
    const settle: Record<string, { resolve: (value: string) => void; reject: (error: Error) => void }> = {};
    const load = vi.fn((filter: string) => new Promise<string>((resolve, reject) => { settle[filter] = { resolve, reject }; }));
    const { result, rerender } = renderHook(({ filter }) => useRemote(() => load(filter), [filter]), { initialProps: { filter: 'a' } });
    rerender({ filter: 'b' });
    await act(async () => {
      settle.b.resolve('respuesta b');
      settle.a.reject(new Error('tarde'));
    });
    expect(result.current).toMatchObject({ data: 'respuesta b', error: '' });
  });

  it('keeps the previous data and reports the error when a refetch fails', async () => {
    const load = vi.fn().mockResolvedValueOnce('viejo').mockRejectedValueOnce(new Error('falló'));
    const { result, rerender } = renderHook(({ revision }) => useRemote(load, [revision]), { initialProps: { revision: 0 } });
    await waitFor(() => expect(result.current.data).toBe('viejo'));
    rerender({ revision: 1 });
    await waitFor(() => expect(result.current.error).toBe('falló'));
    expect(result.current.data).toBe('viejo');
  });

  it('reload asks again and clears the error', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('falló')).mockResolvedValueOnce('listo');
    const { result } = renderHook(() => useRemote(load, []));
    await waitFor(() => expect(result.current.error).toBe('falló'));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.data).toBe('listo'));
    expect(result.current.error).toBe('');
  });
});

describe('useDebounced', () => {
  it('only follows the value after it stops changing', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useDebounced(value, 250), { initialProps: { value: 'a' } });
    rerender({ value: 'ab' });
    act(() => { vi.advanceTimersByTime(249); });
    expect(result.current).toBe('a');
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toBe('ab');
  });
});
