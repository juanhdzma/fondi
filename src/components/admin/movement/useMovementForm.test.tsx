// @vitest-environment jsdom
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_META, S } from '../../../state/state';
import { fmtN } from '../../../utils/format';
import { APORTE, mount, person, RETIRO } from '../../../test/movement-form-kit';

const api = vi.hoisted(() => ({
  postMovimiento: vi.fn(async () => ({ ok: true, message: 'Aporte guardado' })),
  fetchMovementPreview: vi.fn(),
  fetchConversionPreview: vi.fn(),
}));

vi.mock('../../../api/backend', () => ({ ...api, currentTrm: () => 4000 }));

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

    expect(result.current.form.withdrawAll).toBe(false);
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

  it('sends the person that was picked, not the first one, and refuses to send when nobody is eligible', async () => {
    const { result, rerender } = mount();
    act(() => {
      result.current.form.selectPerson('Beto');
      result.current.form.setUsd('100');
      result.current.form.setCop('400000');
      result.current.form.setFundAfter('1.100');
    });
    await act(() => result.current.form.submit());
    expect(api.postMovimiento).toHaveBeenCalledWith(expect.objectContaining({ persona: 'Beto' }), 'key');

    api.postMovimiento.mockClear();
    S.participantes = [];
    rerender();
    act(() => {
      result.current.form.setUsd('100');
      result.current.form.setCop('400000');
      result.current.form.setFundAfter('1.100');
    });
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

  it('drops a chosen total withdrawal when the backend figures change underneath it, so stale amounts are never sent', async () => {
    const { result, rerender } = mount();
    act(() => result.current.form.selectType('retiro'));
    act(() => result.current.form.chooseWithdrawMode('all'));
    expect(result.current.form.totalWithdrawal).toBe(true);

    S.participantes = [person('Ana', 700), person('Beto', 330)];
    rerender();

    expect(result.current.form.withdrawAll).toBe(false);
    expect(result.current.form.usd).toBe('');
    expect(result.current.form.fundAfter).toBe('');
    expect(result.current.actions.statuses.movement?.message).toMatch(/Cambiaron las cifras/);
    await act(() => result.current.form.submit());
    expect(api.postMovimiento).not.toHaveBeenCalled();
  });

  it('drops it too when the selected person stops being eligible and another one takes the slot', () => {
    const { result, rerender } = mount();
    act(() => result.current.form.selectType('retiro'));
    act(() => result.current.form.chooseWithdrawMode('all'));

    S.participantes = [{ ...person('Ana', 660), elegible: false }, person('Beto', 330)];
    rerender();

    expect(result.current.form.selectedPerson).toBe('Beto');
    expect(result.current.form.withdrawAll).toBe(false);
    expect(result.current.form.totalWithdrawal).toBe(false);
  });

  it('never moves partial amounts to another person when the chosen one stops being eligible', async () => {
    const { result, rerender } = mount();
    act(() => result.current.form.selectPerson('Ana'));
    act(() => {
      result.current.form.setUsd('500');
      result.current.form.setFundAfter('600');
    });

    S.participantes = [{ ...person('Ana', 660), elegible: false }, person('Beto', 330)];
    rerender();

    expect(result.current.form.usd).toBe('');
    expect(result.current.form.fundAfter).toBe('');
    expect(result.current.form.step).toBe(1);
    expect(result.current.actions.statuses.movement?.message).toMatch(/«Ana» ya no está disponible/);
    await act(() => result.current.form.submit());
    expect(api.postMovimiento).not.toHaveBeenCalled();
  });

  it('does not reset the form when the person changes because the admin picked another one', () => {
    const { result } = mount();
    act(() => result.current.form.setUsd('500'));
    act(() => result.current.form.selectPerson('Beto'));
    expect(result.current.form.usd).toBe('500');
    expect(result.current.form.selectedPerson).toBe('Beto');
  });

  it('clears the "figures changed" notice on the next edit even if the amounts were already empty', () => {
    const { result, rerender } = mount();
    act(() => result.current.form.selectType('retiro'));
    act(() => result.current.form.chooseWithdrawMode('all'));
    act(() => {
      result.current.form.setUsd('');
      result.current.form.setFundAfter('');
    });
    S.participantes = [person('Ana', 700), person('Beto', 330)];
    rerender();
    expect(result.current.actions.statuses.movement?.message).toMatch(/Cambiaron las cifras/);

    act(() => result.current.form.setUsd('5'));
    expect(result.current.actions.statuses.movement?.message).toBe('');
  });

  it('shows the "figures changed" notice every time it happens, not only the first', () => {
    const { result, rerender } = mount();
    act(() => result.current.form.selectType('retiro'));
    for (const ana of [700, 720]) {
      act(() => result.current.form.chooseWithdrawMode('all'));
      S.participantes = [person('Ana', ana), person('Beto', 330)];
      rerender();
      expect(result.current.actions.statuses.movement?.message).toMatch(/Cambiaron las cifras/);
      act(() => result.current.actions.status('movement', ''));
    }
  });
});
