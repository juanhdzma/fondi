// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoneyInput } from './MoneyInput';

afterEach(cleanup);

const paste = (text: string) => {
  const onChange = vi.fn();
  render(<MoneyInput id="amount" value="" onChange={onChange} />);
  const input = screen.getByRole('textbox') as HTMLInputElement;
  const notPrevented = fireEvent.paste(input, { clipboardData: { getData: () => text } });
  return { onChange, input, prevented: !notPrevented };
};

describe('MoneyInput paste', () => {
  it('reads a spreadsheet value with a dot decimal as a decimal, not as thousands: 1234.56 is not 123.456', () => {
    const { onChange, prevented } = paste('1234.56');
    expect(prevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith('1.234,56');
  });

  it('drops the English thousands commas', () => {
    expect(paste('1,234.56').onChange).toHaveBeenCalledWith('1.234,56');
  });

  it.each([
    ['US$ 12.50', '12,50'],
    ['$1,234.56', '1.234,56'],
    ['4123.456', '4.123,45'],
    ['0.123', '0,12'],
    ['00012', '12'],
    ['1.234', '1.234'],
  ])('pastes %s as %s', (text, shown) => {
    const { onChange, input, prevented } = paste(text);
    expect(prevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith(shown);
    expect(input.value).toBe(shown);
  });

  it('lets a paste without digits through', () => {
    const { onChange, prevented } = paste('abc');
    expect(prevented).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('MoneyInput typing', () => {
  function typeInto(chars: string) {
    const onChange = vi.fn();
    const Controlled = () => {
      const [value, setValue] = useState('');
      return <MoneyInput id="amount" value={value} onChange={next => { setValue(next); onChange(next); }} />;
    };
    render(<Controlled />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    for (const char of chars) {
      fireEvent.input(input, { target: { value: input.value + char }, data: char, inputType: 'insertText' });
    }
    return { onChange, input };
  }

  it('turns a typed decimal point into the decimal comma: 1250.50 is 1.250,50, not 125.050', () => {
    expect(typeInto('1250.50').input.value).toBe('1.250,50');
  });
});

describe('MoneyInput description', () => {
  it('is described by the hint that explains the figure it shows', () => {
    render(<MoneyInput id="amount" value="" onChange={() => {}} describedBy="amount-hint" />);
    expect(screen.getByRole('textbox').getAttribute('aria-describedby')).toBe('amount-hint');
  });
});
