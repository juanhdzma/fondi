// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAdminActions } from '../shared/useAdminActions';
import { useFundForm } from './useFundForm';

const api = vi.hoisted(() => ({
  postFondo: vi.fn(async () => ({ ok: true, message: 'Valuación guardada' })),
  fetchFundPreview: vi.fn(),
}));

vi.mock('../../../api/backend', () => ({ ...api, currentTrm: () => null }));

function mount() {
  return renderHook(() => {
    const actions = useAdminActions(async () => {});
    return { actions, form: useFundForm(actions, 'key') };
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 1, 10, 30) });
  api.postFondo.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useFundForm', () => {
  it('sends the value without a date or a made-up rate, then clears the form', async () => {
    const { result } = mount();
    act(() => result.current.form.setValue('1.250'));
    await act(() => result.current.form.submit());
    expect(api.postFondo).toHaveBeenCalledWith({ valor_total: 1250, trm: null }, 'key');
    expect(result.current.form.value).toBe('');
  });

  it('sends the custom date once and does not reuse it for the next valuation', async () => {
    const { result } = mount();
    act(() => {
      result.current.form.setValue('1.250');
      result.current.form.pick.setMode('custom');
    });
    await act(() => result.current.form.submit());
    expect(api.postFondo).toHaveBeenCalledWith({ fecha: '2026-06-01T10:30', valor_total: 1250, trm: null }, 'key');
    expect(result.current.form.pick.mode).toBe('now');
  });

  it('asks for the value and for a date before calling the backend', async () => {
    const { result } = mount();
    await act(() => result.current.form.submit());
    expect(result.current.actions.statuses.fund?.message).toBe('Ingresa el valor del fondo');

    act(() => {
      result.current.form.setValue('1.250');
      result.current.form.pick.setMode('custom');
    });
    act(() => result.current.form.pick.setDate(''));
    await act(() => result.current.form.submit());
    expect(result.current.actions.statuses.fund?.message).toBe('Selecciona una fecha');
    expect(api.postFondo).not.toHaveBeenCalled();
  });
});
