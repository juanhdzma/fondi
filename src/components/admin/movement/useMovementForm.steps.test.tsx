// @vitest-environment jsdom
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_META, S } from '../../../state/state';
import { APORTE, mount, person, RETIRO } from '../../../test/movement-form-kit';

const api = vi.hoisted(() => ({
  postMovimiento: vi.fn(),
  fetchMovementPreview: vi.fn(),
  fetchConversionPreview: vi.fn(),
}));

vi.mock('../../../api/backend', () => ({ ...api, currentTrm: () => 4000 }));

beforeEach(() => {
  S.meta = { ...EMPTY_META, tipo_defecto: 'aporte', tipos: [APORTE, RETIRO] };
  S.participantes = [person('Ana', 660), person('Beto', 330)];
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 1, 10, 30) });
  api.fetchMovementPreview.mockReset();
  api.fetchConversionPreview.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useMovementForm steps', () => {
  const fill = (result: ReturnType<typeof mount>['result']) => act(() => {
    result.current.form.setUsd('100');
    result.current.form.setCop('400000');
    result.current.form.setFundAfter('1.100');
  });

  it('step 2 needs an eligible person', async () => {
    S.participantes = [];
    const { result } = mount();
    await act(() => result.current.form.goToStep(2));
    expect(result.current.form.step).toBe(1);
    expect(result.current.actions.statuses.movement).toEqual({ message: 'Elige un participante', tone: 'err' });
  });

  it('step 3 does not advance without an amount, and never asks the backend', async () => {
    const { result } = mount();
    await act(() => result.current.form.goToStep(3));
    expect(result.current.form.step).toBe(1);
    expect(result.current.actions.statuses.movement?.tone).toBe('err');
    expect(api.fetchMovementPreview).not.toHaveBeenCalled();
  });

  it('step 3 does not advance with an amount but no fund value after the movement', async () => {
    const { result } = mount();
    act(() => { result.current.form.setUsd('100'); result.current.form.setCop('400000'); });
    await act(() => result.current.form.goToStep(3));
    expect(result.current.form.step).toBe(1);
    expect(result.current.actions.statuses.movement?.tone).toBe('err');
  });

  it('step 3 asks the backend with the rate of the day and shows its answer', async () => {
    api.fetchMovementPreview.mockResolvedValueOnce({ cuotas: 100 });
    api.fetchConversionPreview.mockResolvedValueOnce({ monto_cop: 400000, trm_aplicada: 4000, aviso: null });
    const { result } = mount();
    fill(result);
    await act(() => result.current.form.goToStep(3));
    expect(api.fetchMovementPreview).toHaveBeenCalledWith({ persona: 'Ana', tipo: 'aporte', monto: 100, valor_total: 1100, retiro_total: false, monto_cop: 400000, trm: 4000 });
    expect(result.current.form.step).toBe(3);
    expect(result.current.form.sharePreview).toEqual({ cuotas: 100 });
    expect(api.fetchConversionPreview).toHaveBeenCalledWith({ monto: 100, monto_cop: 400000, trm: 4000 });
  });

  it('step 3 asks the conversion with the typed rate when the admin chose to type it', async () => {
    api.fetchMovementPreview.mockResolvedValueOnce({ cuotas: 100 });
    api.fetchConversionPreview.mockResolvedValueOnce({ monto_cop: 410000, trm_aplicada: 4100, aviso: null });
    const { result } = mount();
    act(() => {
      result.current.form.setConversionMode('trm');
      result.current.form.setUsd('100');
      result.current.form.setExchangeRate('4.100');
      result.current.form.setFundAfter('1.100');
    });
    await act(() => result.current.form.goToStep(3));
    expect(api.fetchConversionPreview).toHaveBeenCalledWith({ monto: 100, trm_dia: 4100, trm: 4000 });
  });

  it('step 3 sends the chosen date so the preview fails like the write would', async () => {
    api.fetchMovementPreview.mockResolvedValue({ cuotas: 100 });
    api.fetchConversionPreview.mockResolvedValue({ monto_cop: 400000, trm_aplicada: 4000, aviso: null });
    const { result } = mount();
    fill(result);
    act(() => result.current.form.pick.setMode('custom'));
    await act(() => result.current.form.goToStep(3));
    expect(api.fetchMovementPreview).toHaveBeenCalledWith(expect.objectContaining({ fecha: '2026-06-01T10:30' }));
  });

  it('a rejection from the backend keeps the step and shows its message', async () => {
    api.fetchMovementPreview.mockRejectedValueOnce(new Error('Beto tiene 10 cuotas y el retiro pide 20'));
    api.fetchConversionPreview.mockResolvedValue({ monto_cop: 400000, trm_aplicada: 4000, aviso: null });
    const { result } = mount();
    fill(result);
    await act(() => result.current.form.goToStep(3));
    expect(result.current.form.step).toBe(1);
    expect(result.current.actions.statuses.movement).toEqual({ message: 'Beto tiene 10 cuotas y el retiro pide 20', tone: 'err' });
  });

  it('with a custom date a rejected preview still opens step 3, where the date can be fixed', async () => {
    api.fetchMovementPreview.mockRejectedValue(new Error('La fecha no puede ser anterior al último movimiento de Beto'));
    api.fetchConversionPreview.mockResolvedValue({ monto_cop: 400000, trm_aplicada: 4000, aviso: null });
    const { result } = mount();
    fill(result);
    act(() => result.current.form.pick.setMode('custom'));
    await act(() => result.current.form.goToStep(3));
    expect(result.current.form.step).toBe(3);
    expect(result.current.actions.statuses.movement?.message ?? '').toBe('');
  });

  it('step 3 lets a total withdrawal through while its figures are the ones that were chosen', async () => {
    api.fetchMovementPreview.mockResolvedValue({ cuotas: -660 });
    const { result } = mount();
    act(() => { result.current.form.selectType('retiro'); result.current.form.chooseWithdrawMode('all'); });
    await act(() => result.current.form.goToStep(3));
    expect(result.current.form.step).toBe(3);
    expect(result.current.form.withdrawAll).toBe(true);
  });

  it('labels a custom date with a cleared time as midnight', () => {
    const { result } = mount();
    act(() => result.current.form.pick.setMode('custom'));
    act(() => { result.current.form.pick.setDate('2026-06-01'); result.current.form.pick.setTime(''); });
    expect(result.current.form.whenLabel.endsWith(', 00:00')).toBe(true);
  });

  it('does not ask for the conversion while the dollar amount is empty, and asks once it is typed and the typing pauses', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date(2026, 5, 1, 10, 30) });
    api.fetchConversionPreview.mockResolvedValue({ monto_cop: 400000, trm_aplicada: 4000, aviso: null });
    const { result } = mount();
    act(() => result.current.form.setCop('400000'));
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(api.fetchConversionPreview).not.toHaveBeenCalled();

    act(() => result.current.form.setUsd('100'));
    await act(async () => { await vi.advanceTimersByTimeAsync(249); });
    expect(api.fetchConversionPreview).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(api.fetchConversionPreview).toHaveBeenCalledTimes(1);
  });

  it('a zero COP amount in COP mode does not ask for the conversion', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date(2026, 5, 1, 10, 30) });
    const { result } = mount();
    act(() => { result.current.form.setUsd('100'); result.current.form.setCop('0'); });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(api.fetchConversionPreview).not.toHaveBeenCalled();
  });

  it('an amount below one dollar still asks for the conversion preview', async () => {
    api.fetchConversionPreview.mockResolvedValue({ monto_cop: 2000, trm_aplicada: 4000, aviso: null });
    const { result } = mount();
    act(() => { result.current.form.setUsd('0,5'); result.current.form.setCop('2000'); });
    await vi.waitFor(() => expect(api.fetchConversionPreview).toHaveBeenCalledWith(expect.objectContaining({ monto: 0.5, monto_cop: 2000 }), expect.anything()));
  });
});
