// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnknownOutcomeError } from '../../../utils/error-message';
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
  api.fetchFundPreview.mockReset();
  api.fetchFundPreview.mockResolvedValue({ precio_cuota: 1, cambio_pct: 0, aviso: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useFundForm', () => {
  it('sends the value without a date or a made-up rate, then clears the form', async () => {
    const { result } = mount();
    act(() => result.current.form.setValue('1.250'));
    await act(() => result.current.form.request());
    expect(api.postFondo).toHaveBeenCalledWith({ valor_total: 1250, trm: null }, 'key');
    expect(result.current.form.value).toBe('');
  });

  it('sends the custom date once and does not reuse it for the next valuation', async () => {
    const { result } = mount();
    act(() => {
      result.current.form.setValue('1.250');
      result.current.form.pick.setMode('custom');
    });
    await act(() => result.current.form.request());
    expect(api.postFondo).toHaveBeenCalledWith({ fecha: '2026-06-01T10:30', valor_total: 1250, trm: null }, 'key');
    expect(result.current.form.pick.mode).toBe('now');
  });

  it('two requests in a row make one preview and one write, and the form is busy while it asks', async () => {
    let release!: (value: unknown) => void;
    api.fetchFundPreview.mockReturnValue(new Promise(resolve => { release = resolve; }));
    const { result } = mount();
    act(() => result.current.form.setValue('1.250'));

    let first!: Promise<unknown>;
    act(() => { first = result.current.form.request(); });
    expect(result.current.actions.busy).toBe('fund');
    await act(() => result.current.form.request());
    await act(async () => {
      release({ precio_cuota: 1, cambio_pct: 0, aviso: null });
      await first;
    });

    expect(api.fetchFundPreview).toHaveBeenCalledTimes(1);
    expect(api.postFondo).toHaveBeenCalledTimes(1);
    expect(result.current.actions.busy).toBe('');
  });

  it('a network failure on the save says it may already be stored', async () => {
    api.postFondo.mockRejectedValueOnce(new UnknownOutcomeError('No pude conectar'));
    const { result } = mount();
    act(() => result.current.form.setValue('1.250'));
    await act(() => result.current.form.request());

    expect(result.current.actions.statuses.fund?.message).toContain('No supe si se guardó');
    expect(result.current.form.value).toBe('1.250');
  });

  it('asks for the value and for a date before calling the backend', async () => {
    const { result } = mount();
    await act(() => result.current.form.request());
    expect(result.current.actions.statuses.fund?.message).toBe('Ingresa el valor del fondo');

    act(() => {
      result.current.form.setValue('1.250');
      result.current.form.pick.setMode('custom');
    });
    act(() => result.current.form.pick.setDate(''));
    await act(() => result.current.form.request());
    expect(result.current.actions.statuses.fund?.message).toBe('Selecciona una fecha');
    expect(api.postFondo).not.toHaveBeenCalled();
  });

  it('asks for confirmation before saving when the backend warns about the price change', async () => {
    api.fetchFundPreview.mockResolvedValue({ precio_cuota: 100, cambio_pct: 9900, aviso: 'Confirma: la cuota sube 9900% de un solo golpe' });
    const { result } = mount();
    act(() => result.current.form.setValue('100.000'));
    await vi.waitFor(() => expect(result.current.form.preview.data?.aviso).toContain('9900%'));

    await act(() => result.current.form.request());
    expect(result.current.form.confirming).toBe(true);
    expect(api.postFondo).not.toHaveBeenCalled();

    await act(() => result.current.form.submit());
    expect(result.current.form.confirming).toBe(false);
    expect(api.postFondo).toHaveBeenCalledWith({ valor_total: 100000, trm: null }, 'key');
  });

  it('asks the backend again on save, so typing and pressing save at once still gets the warning', async () => {
    api.fetchFundPreview.mockResolvedValue({ precio_cuota: 100, cambio_pct: 9900, aviso: 'Confirma: la cuota sube 9900%' });
    const { result } = mount();
    act(() => result.current.form.setValue('100.000'));

    await act(() => result.current.form.request());

    expect(api.fetchFundPreview).toHaveBeenCalledWith({ valor_total: 100000 });
    expect(result.current.form.confirming).toBe(true);
    expect(api.postFondo).not.toHaveBeenCalled();
  });

  it('does not save when the preview fails: the log has no undo', async () => {
    api.fetchFundPreview.mockRejectedValue(new Error('El servidor no respondió'));
    const { result } = mount();
    act(() => result.current.form.setValue('100.000'));

    await act(() => result.current.form.request());

    expect(result.current.actions.statuses.fund).toEqual({ message: 'El servidor no respondió', tone: 'err' });
    expect(api.postFondo).not.toHaveBeenCalled();
  });

  it('saves straight away when the backend has nothing to warn about', async () => {
    api.fetchFundPreview.mockResolvedValue({ precio_cuota: 1.1, cambio_pct: 10, aviso: null });
    const { result } = mount();
    act(() => result.current.form.setValue('1.100'));
    await vi.waitFor(() => expect(result.current.form.preview.data?.precio_cuota).toBe(1.1));

    await act(() => result.current.form.request());

    expect(result.current.form.confirming).toBe(false);
    expect(api.postFondo).toHaveBeenCalledTimes(1);
  });
});

describe('useFundForm, errors and a worthless fund', () => {
  it('clears the error as soon as the value is edited', async () => {
    const { result } = mount();
    await act(() => result.current.form.request());
    expect(result.current.actions.statuses.fund?.tone).toBe('err');
    act(() => result.current.form.setValue('5'));
    expect(result.current.actions.statuses.fund?.message ?? '').toBe('');
  });

  it('accepts a value of zero: a fund that lost everything while still having shares', async () => {
    const { result } = mount();
    act(() => result.current.form.setValue('0'));
    await act(() => result.current.form.request());
    expect(api.postFondo).toHaveBeenCalledWith({ valor_total: 0, trm: null }, 'key');
  });
});

describe('useFundForm, double submit', () => {
  it('writes once when the button is pressed twice while the preview is still on its way', async () => {
    let release: (value: { precio_cuota: number; cambio_pct: number; aviso: null }) => void = () => {};
    api.fetchFundPreview.mockImplementation(() => new Promise(resolve => { release = resolve; }));
    const { result } = mount();
    act(() => result.current.form.setValue('1.250'));
    let first: Promise<void> = Promise.resolve();
    let second: Promise<void> = Promise.resolve();
    act(() => { first = result.current.form.request(); second = result.current.form.request(); });
    await act(async () => { release({ precio_cuota: 1, cambio_pct: 0, aviso: null }); await Promise.all([first, second]); });
    expect(api.postFondo).toHaveBeenCalledTimes(1);
  });
});
