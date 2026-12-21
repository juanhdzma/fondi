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

  it('leaves a local thousands pasted value to the normal input handling', () => {
    const { onChange, prevented } = paste('1.234');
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
