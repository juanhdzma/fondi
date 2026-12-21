// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_META, S, type Participant } from '../../../state/state';
import { fmtN } from '../../../utils/format';
import { useAdminActions } from '../shared/useAdminActions';
import { useMovementForm } from './useMovementForm';

const api = vi.hoisted(() => ({
  postMovimiento: vi.fn(async () => ({ ok: true, message: 'Aporte guardado' })),
  fetchMovementPreview: vi.fn(),
  fetchConversionPreview: vi.fn(),
}));

vi.mock('../../../api/backend', () => ({ ...api, currentTrm: () => 4000 }));

const APORTE = { valor: 'aporte', etiqueta: 'Aporte', etiqueta_filtro: 'Aportes', requiere_conversion: true, permite_retiro_total: false, tono: 'pos' as const };
const RETIRO = { valor: 'retiro', etiqueta: 'Retiro', etiqueta_filtro: 'Retiros', requiere_conversion: false, permite_retiro_total: true, tono: 'neg' as const };

const person = (nombre: string, monto: number): Participant => ({
  nombre, activo: true, oculto: false, elegible: true, cuotas: monto, valor_actual: monto, posicion: 0,
  retiro_total: { monto, valor_total_despues: 1100 - monto },
});

function mount() {
  const onRefresh = vi.fn(async () => {});
  const hook = renderHook(() => {
    const actions = useAdminActions(onRefresh);
    return { actions, form: useMovementForm(actions, 'key') };
  });
  return { ...hook, onRefresh };
}

beforeEach(() => {
  S.meta = { ...EMPTY_META, tipo_defecto: 'aporte', tipos: [APORTE, RETIRO] };
  S.participantes = [person('Ana', 660), person('Beto', 330)];
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 1, 10, 30) });
  api.postMovimiento.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useMovementForm', () => {
  it('starts as the default type of the backend, with the first eligible person', () => {
    const { result } = mount();
    expect(result.current.form.type).toBe('aporte');
    expect(result.current.form.needsConversion).toBe(true);
    expect(result.current.form.selectedPerson).toBe('Ana');
  });

  it('"Retirar todo" fills the amount and the fund value from what the backend computed for that person', () => {
    const { result } = mount();
    act(() => result.current.form.selectType('retiro'));
    act(() => result.current.form.chooseWithdrawMode('all'));
    expect(result.current.form.usd).toBe(fmtN(660));
    expect(result.current.form.fundAfter).toBe(fmtN(440));
    expect(result.current.form.totalWithdrawal).toBe(true);
  });

  it('choosing another person drops the total withdrawal and its amounts: they were Ana\'s, not Beto\'s', () => {
    const { result } = mount();
    act(() => result.current.form.selectType('retiro'));
    act(() => result.current.form.chooseWithdrawMode('all'));
    act(() => result.current.form.selectPerson('Beto'));
    expect(result.current.form.withdrawAll).toBe(false);
    expect(result.current.form.totalWithdrawal).toBe(false);
    expect(result.current.form.usd).toBe('');
    expect(result.current.form.fundAfter).toBe('');
  });

  it('going back to Parcial clears the amounts that "Retirar todo" had filled, so a partial withdrawal never leaves a share residue', () => {
    const { result } = mount();
    act(() => result.current.form.selectType('retiro'));
    act(() => result.current.form.chooseWithdrawMode('all'));
    act(() => result.current.form.chooseWithdrawMode('partial'));
    expect(result.current.form.withdrawAll).toBe(false);
    expect(result.current.form.usd).toBe('');
    expect(result.current.form.fundAfter).toBe('');
  });

  it('picking Parcial when it already was Parcial keeps what was typed', () => {
    const { result } = mount();
    act(() => result.current.form.setUsd('100'));
    act(() => result.current.form.chooseWithdrawMode('partial'));
    expect(result.current.form.usd).toBe('100');
  });

  it('keeps the typed amounts when the same person is chosen again', () => {
    const { result } = mount();
    act(() => result.current.form.setUsd('100'));
    act(() => result.current.form.selectPerson('Ana'));
    expect(result.current.form.usd).toBe('100');
  });

  it('switching away from a withdrawal clears the total withdrawal so coming back does not resurrect it', () => {
    const { result } = mount();
    act(() => result.current.form.selectType('retiro'));
    act(() => result.current.form.chooseWithdrawMode('all'));
    act(() => result.current.form.selectType('aporte'));
    act(() => result.current.form.selectType('retiro'));
    expect(result.current.form.withdrawAll).toBe(false);
    expect(result.current.form.usd).toBe('');
  });

  it('sends the typed contribution, lets the backend stamp the time and starts over after saving', async () => {
    const { result, onRefresh } = mount();
    act(() => {
      result.current.form.setUsd('100');
      result.current.form.setCop('400000');
      result.current.form.setFundAfter('1.100');
    });
    await act(() => result.current.form.submit());

    expect(api.postMovimiento).toHaveBeenCalledWith({
      persona: 'Ana', tipo: 'aporte', monto: 100, monto_cop: 400000, fondo: { valor_total: 1100, trm: 4000 }, retiro_total: false,
    }, 'key');
    expect(onRefresh).toHaveBeenCalled();
    expect(result.current.form.usd).toBe('');
    expect(result.current.form.fundAfter).toBe('');
    expect(result.current.form.cop).toBe('');
    expect(result.current.form.exchangeRate).toBe('');
    expect(result.current.form.withdrawAll).toBe(false);
    expect(result.current.form.step).toBe(1);
  });

  it('never sends a total withdrawal for someone who has no shares to withdraw', async () => {
    S.participantes = [{ ...person('Ana', 0), retiro_total: null }];
    const { result } = mount();
    act(() => result.current.form.selectType('retiro'));
    act(() => {
      result.current.form.chooseWithdrawMode('all');
      result.current.form.setUsd('10');
      result.current.form.setFundAfter('90');
    });
    await act(() => result.current.form.submit());

    expect(api.postMovimiento).toHaveBeenCalledWith(expect.objectContaining({ retiro_total: false }), 'key');
  });

  it('choosing the same person or type again keeps a total withdrawal that is already set', () => {
    const { result } = mount();
    act(() => result.current.form.selectType('retiro'));
    act(() => result.current.form.chooseWithdrawMode('all'));
    act(() => result.current.form.selectPerson('Ana'));
    act(() => result.current.form.selectType('retiro'));
    expect(result.current.form.withdrawAll).toBe(true);
    expect(result.current.form.usd).toBe(fmtN(660));
  });

  it('a total withdrawal whose figures changed since it was chosen is not sent: the person must choose it again', async () => {
    const { result, rerender } = mount();
    act(() => { result.current.form.selectType('retiro'); result.current.form.chooseWithdrawMode('all'); });
    S.participantes = [person('Ana', 700), person('Beto', 330)];
    rerender();
    await act(() => result.current.form.submit());
    expect(api.postMovimiento).not.toHaveBeenCalled();
    expect(result.current.form.withdrawAll).toBe(false);
    await vi.waitFor(() => expect(result.current.actions.statuses.movement?.message).toContain('cambiaron'));
  });

  it('a total withdrawal whose person has no shares left is not sent either', async () => {
    const { result, rerender } = mount();
    act(() => { result.current.form.selectType('retiro'); result.current.form.chooseWithdrawMode('all'); });
    S.participantes = [{ ...person('Ana', 0), retiro_total: null }, person('Beto', 330)];
    rerender();
    await act(() => result.current.form.submit());
    expect(api.postMovimiento).not.toHaveBeenCalled();
  });

  it('sends the custom date and forgets it after saving', async () => {
    const { result } = mount();
    act(() => {
      result.current.form.setUsd('100');
      result.current.form.setCop('400000');
      result.current.form.setFundAfter('1.100');
      result.current.form.pick.setMode('custom');
    });
    await act(() => result.current.form.submit());

    expect(api.postMovimiento).toHaveBeenCalledWith(expect.objectContaining({ fecha: '2026-06-01T10:30' }), 'key');
    expect(result.current.form.pick.mode).toBe('now');
  });

  it('refuses to save while the custom date is empty', async () => {
    const { result } = mount();
    act(() => {
      result.current.form.setUsd('100');
      result.current.form.setCop('400000');
      result.current.form.setFundAfter('1.100');
      result.current.form.pick.setMode('custom');
    });
    act(() => result.current.form.pick.setDate(''));
    await act(() => result.current.form.submit());

    expect(api.postMovimiento).not.toHaveBeenCalled();
    expect(result.current.actions.statuses.movement).toEqual({ message: 'Selecciona una fecha', tone: 'err' });
  });

  it('asks for the missing amount before calling the backend', async () => {
    const { result } = mount();
    await act(() => result.current.form.submit());
    expect(api.postMovimiento).not.toHaveBeenCalled();
    expect(result.current.actions.statuses.movement?.message).toBe('Ingresa el monto en USD');
  });

  it('does not start as a total withdrawal even for a type that allows it', () => {
    const { result } = mount();
    act(() => result.current.form.selectType('retiro'));
    expect(result.current.form.withdrawAll).toBe(false);
    expect(result.current.form.totalWithdrawal).toBe(false);
  });

  describe('steps', () => {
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
      expect(api.fetchMovementPreview).toHaveBeenCalledWith({ persona: 'Ana', tipo: 'aporte', monto: 100, valor_total: 1100, retiro_total: false, trm: 4000 });
      expect(result.current.form.step).toBe(3);
      expect(result.current.form.sharePreview).toEqual({ cuotas: 100 });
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

    it('labels a custom date with a cleared time as midnight', () => {
      const { result } = mount();
      act(() => result.current.form.pick.setMode('custom'));
      act(() => { result.current.form.pick.setDate('2026-06-01'); result.current.form.pick.setTime(''); });
      expect(result.current.form.whenLabel.endsWith(', 00:00')).toBe(true);
    });

    it('does not ask for the conversion while the dollar amount is empty', async () => {
      api.fetchConversionPreview.mockClear();
      const { result } = mount();
      act(() => result.current.form.setCop('400000'));
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(api.fetchConversionPreview).not.toHaveBeenCalled();
    });

    it('an amount below one dollar still asks for the conversion preview', async () => {
      api.fetchConversionPreview.mockResolvedValue({ monto_cop: 2000, trm_aplicada: 4000, aviso: null });
      const { result } = mount();
      act(() => { result.current.form.setUsd('0,5'); result.current.form.setCop('2000'); });
      await vi.waitFor(() => expect(api.fetchConversionPreview).toHaveBeenCalledWith(expect.objectContaining({ monto: 0.5, monto_cop: 2000 }), expect.anything()));
    });
  });
});
