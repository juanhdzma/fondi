// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PopoverMenu } from './PopoverMenu';

const options = [{ value: 'a', label: 'Alfa' }, { value: 'b', label: 'Beta' }, { value: 'c', label: 'Gamma' }];
const hide = vi.fn();

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'hidePopover', { configurable: true, value: hide });
  hide.mockClear();
});
afterEach(cleanup);

// jsdom has no popover: without the attribute the menu is rendered, so its items can take focus.
const show = (onChange = vi.fn(), value = 'b') => {
  render(<PopoverMenu options={options} value={value} shown="Beta" onChange={onChange} ariaLabel="Período" align="start" minWidth={120} />);
  const menu = screen.getByRole('radiogroup', { hidden: true });
  menu.removeAttribute('popover');
  return { onChange, menu, radios: screen.getAllByRole('radio') };
};

describe('PopoverMenu', () => {
  it('names the trigger with its label and the shown value, and checks only the current option', () => {
    const { radios } = show();
    expect(screen.getByRole('button', { name: 'Período: Beta' })).toBeTruthy();
    expect(radios.map(radio => radio.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
  });

  it('choosing an option reports it and closes the menu', () => {
    const { onChange, radios } = show();
    fireEvent.click(radios[2]);
    expect(onChange).toHaveBeenCalledWith('c');
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('opening focuses the checked option', () => {
    const { menu, radios } = show();
    fireEvent(menu, Object.assign(new Event('toggle'), { newState: 'open' }));
    expect(document.activeElement).toBe(radios[1]);
  });

  it('opening without a checked option focuses the first one, and closing does not steal focus', () => {
    const { menu, radios } = show(vi.fn(), 'zzz');
    fireEvent(menu, Object.assign(new Event('toggle'), { newState: 'open' }));
    expect(document.activeElement).toBe(radios[0]);
    radios[2].focus();
    fireEvent(menu, Object.assign(new Event('toggle'), { newState: 'closed' }));
    expect(document.activeElement).toBe(radios[2]);
  });

  it.each([
    ['ArrowDown', 1, 2], ['ArrowUp', 1, 0], ['Home', 1, 0], ['End', 1, 2], ['ArrowDown', 2, 0], ['ArrowUp', 0, 2],
  ])('%s from option %i moves the focus to option %i', (key, from, to) => {
    const { menu, radios } = show();
    radios[from].focus();
    fireEvent.keyDown(menu, { key });
    expect(document.activeElement).toBe(radios[to]);
  });

  it('ignores other keys', () => {
    const { menu, radios } = show();
    radios[1].focus();
    fireEvent.keyDown(menu, { key: 'a' });
    expect(document.activeElement).toBe(radios[1]);
  });
});
