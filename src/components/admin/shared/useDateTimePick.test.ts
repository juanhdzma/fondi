// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDateTimePick } from './useDateTimePick';

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 1, 10, 30) }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useDateTimePick', () => {
  it('lets the backend stamp the moment while it is in "now" mode', () => {
    const { result } = renderHook(() => useDateTimePick());
    expect(result.current.mode).toBe('now');
    expect(result.current.fecha).toBeUndefined();
    expect(result.current.error).toBe('');
  });

  it('shows midnight as the time of a date picked without one, the same one the stamp uses', () => {
    const { result } = renderHook(() => useDateTimePick());
    act(() => result.current.setMode('custom'));
    act(() => { result.current.setDate('2026-05-05'); result.current.setTime(''); });
    expect(result.current.shownTime).toBe('00:00');
    expect(result.current.fecha).toBe('2026-05-05T00:00');
  });

  it('offers the current local date and time when switching to a custom one', () => {
    const { result } = renderHook(() => useDateTimePick());
    act(() => result.current.setMode('custom'));
    expect(result.current.fecha).toBe('2026-06-01T10:30');
  });

  it('refreshes the offered moment every time custom mode is opened, not the one from mount', () => {
    const { result } = renderHook(() => useDateTimePick());
    act(() => result.current.setMode('custom'));
    act(() => result.current.setMode('now'));
    vi.setSystemTime(new Date(2026, 5, 1, 15, 45));
    act(() => result.current.setMode('custom'));
    expect(result.current.fecha).toBe('2026-06-01T15:45');
  });

  it('keeps what the person typed while the custom mode stays open', () => {
    const { result } = renderHook(() => useDateTimePick());
    act(() => result.current.setMode('custom'));
    act(() => result.current.setDate('2026-05-20'));
    act(() => result.current.setTime('08:00'));
    act(() => result.current.setMode('custom'));
    expect(result.current.fecha).toBe('2026-05-20T08:00');
  });

  it('asks for a date when the custom one was cleared', () => {
    const { result } = renderHook(() => useDateTimePick());
    act(() => result.current.setMode('custom'));
    act(() => result.current.setDate(''));
    expect(result.current.fecha).toBe('');
    expect(result.current.error).toBe('Selecciona una fecha');
  });

  it('sends midnight when the time was cleared, never a date ending in "T"', () => {
    const { result } = renderHook(() => useDateTimePick());
    act(() => result.current.setMode('custom'));
    act(() => { result.current.setDate('2026-06-01'); result.current.setTime(''); });
    expect(result.current.fecha).toBe('2026-06-01T00:00');
    expect(result.current.error).toBe('');
  });

  it('goes back to "now" after a save so the next write does not reuse the custom date', () => {
    const { result } = renderHook(() => useDateTimePick());
    act(() => result.current.setMode('custom'));
    act(() => result.current.reset());
    expect(result.current.mode).toBe('now');
    expect(result.current.fecha).toBeUndefined();
  });
});
