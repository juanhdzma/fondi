// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePreview } from './usePreview';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(250); });

describe('usePreview', () => {
  it('waits for the typing to pause before asking the backend', async () => {
    const load = vi.fn(async (input: { monto: number }) => input.monto * 2);
    const { rerender } = renderHook(({ monto }) => usePreview({ monto }, load), { initialProps: { monto: 1 } });
    await flush();
    load.mockClear();
    rerender({ monto: 12 });
    rerender({ monto: 123 });
    act(() => { vi.advanceTimersByTime(249); });
    expect(load).not.toHaveBeenCalled();
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith({ monto: 123 }, expect.any(AbortSignal));
  });

  it('hides the answer of the previous input at once, without waiting for the debounce, so it cannot be saved against', async () => {
    const load = vi.fn(async (input: { monto: number }) => input.monto * 2);
    const { result, rerender } = renderHook(({ monto }) => usePreview({ monto }, load), { initialProps: { monto: 1 } });
    await flush();
    expect(result.current.data).toBe(2);

    rerender({ monto: 5 });
    expect(result.current.data).toBeNull();
    await flush();
    expect(result.current.data).toBe(10);

    rerender({ monto: 1 });
    expect(result.current.data).toBeNull();
  });

  it('never lets an old answer overwrite the one for the latest input', async () => {
    const resolvers: Record<number, (value: number) => void> = {};
    const load = vi.fn((input: { monto: number }, signal: AbortSignal) => new Promise<number>((resolve, reject) => {
      resolvers[input.monto] = resolve;
      signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const { result, rerender } = renderHook(({ monto }) => usePreview({ monto }, load), { initialProps: { monto: 1 } });
    await flush();
    rerender({ monto: 2 });
    await flush();
    await act(async () => {
      resolvers[2](20);
      resolvers[1](10);
    });
    expect(result.current.data).toBe(20);
  });

  it('a manual set cancels the request in flight and its late answer cannot overwrite the receipt', async () => {
    let resolveOld: (value: number) => void = () => {};
    const signals: AbortSignal[] = [];
    const load = vi.fn((_: { monto: number }, signal: AbortSignal) => new Promise<number>(resolve => {
      signals.push(signal);
      resolveOld = resolve;
    }));
    const { result, rerender } = renderHook(({ monto }) => usePreview({ monto }, load), { initialProps: { monto: 1 } });
    await flush();
    rerender({ monto: 2 });

    act(() => result.current.set(99));
    await act(async () => { resolveOld(10); });

    expect(signals[0].aborted).toBe(true);
    expect(result.current.data).toBe(99);
  });

  it('ignores the failure of a request that was already superseded', async () => {
    const settle: Record<number, { resolve: (value: number) => void; reject: (error: Error) => void }> = {};
    const load = vi.fn((input: { monto: number }) => new Promise<number>((resolve, reject) => { settle[input.monto] = { resolve, reject }; }));
    const { result, rerender } = renderHook(({ monto }) => usePreview({ monto }, load), { initialProps: { monto: 1 } });
    await flush();
    rerender({ monto: 2 });
    await flush();
    await act(async () => {
      settle[2].resolve(20);
      settle[1].reject(new Error('tarde'));
    });
    expect(result.current).toMatchObject({ data: 20, error: '' });
  });

  it('shows the error of the backend and clears it when the input goes away', async () => {
    const load = vi.fn().mockRejectedValue(new Error('Monto: debe ser mayor que 0'));
    const { result, rerender } = renderHook(({ input }) => usePreview(input, load), { initialProps: { input: { monto: 0 } as { monto: number } | null } });
    await flush();
    expect(result.current.error).toBe('Monto: debe ser mayor que 0');
    rerender({ input: null });
    await flush();
    expect(result.current).toMatchObject({ data: null, error: '' });
  });

  it('drops the previous answer as soon as the input changes, so the hint never describes an older amount', async () => {
    let release: (value: number) => void = () => {};
    const load = vi.fn((input: { monto: number }) => (input.monto === 1 ? Promise.resolve(10) : new Promise<number>(resolve => { release = resolve; })));
    const { result, rerender } = renderHook(({ monto }) => usePreview({ monto }, load), { initialProps: { monto: 1 } });
    await flush();
    expect(result.current.data).toBe(10);
    rerender({ monto: 2 });
    await flush();
    expect(result.current.data).toBeNull();
    await act(async () => release(20));
    expect(result.current.data).toBe(20);
  });

  it('keeps the answer that was set by hand when the debounced input catches up to it', async () => {
    const load = vi.fn(async (input: { monto: number }) => input.monto * 2);
    const { result, rerender } = renderHook(({ monto }) => usePreview({ monto }, load), { initialProps: { monto: 1 } });
    await flush();
    rerender({ monto: 5 });
    act(() => result.current.set(777));
    load.mockClear();

    await flush();

    expect(load).not.toHaveBeenCalled();
    expect(result.current.data).toBe(777);
  });

  it('asks again when the input changes after the answer that was set by hand', async () => {
    const load = vi.fn(async (input: { monto: number }) => input.monto * 2);
    const { result, rerender } = renderHook(({ monto }) => usePreview({ monto }, load), { initialProps: { monto: 1 } });
    await flush();
    rerender({ monto: 5 });
    act(() => result.current.set(777));
    await flush();
    rerender({ monto: 6 });
    await flush();

    expect(result.current.data).toBe(12);
  });
});

describe('usePreview, returning to a preset key', () => {
  it('asks again when the input comes back to the one that was set by hand, so another input\'s answer never stays', async () => {
    const load = vi.fn(async (input: { monto: number }) => input.monto * 2);
    const { result, rerender } = renderHook(({ monto }) => usePreview({ monto }, load), { initialProps: { monto: 1 } });
    await flush();
    act(() => result.current.set(10));
    rerender({ monto: 2 });
    await flush();
    expect(result.current.data).toBe(4);
    load.mockClear();
    rerender({ monto: 1 });
    await flush();
    expect(load).toHaveBeenCalledWith({ monto: 1 }, expect.any(AbortSignal));
    expect(result.current.data).toBe(2);
  });
});
