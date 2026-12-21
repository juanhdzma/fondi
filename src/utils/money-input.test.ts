import { describe, expect, it } from 'vitest';
import { fmtMoneyInput, parseMoneyValue, pastedAsLocalDecimal, typedDotToComma } from './money-input';

function fakeInput(value: string, caret = value.length) {
  const input = {
    value,
    selectionStart: caret as number | null,
    setSelectionRange(pos: number) { input.selectionStart = pos; },
  };
  return input as unknown as HTMLInputElement & { selectionStart: number };
}

describe('fmtMoneyInput', () => {
  it('groups thousands with a dot', () => {
    const el = fakeInput('1234567');
    fmtMoneyInput(el, 0);
    expect(el.value).toBe('1.234.567');
  });

  it('drops anything that is not a number', () => {
    const el = fakeInput('12a3$4');
    fmtMoneyInput(el, 0);
    expect(el.value).toBe('1.234');
  });

  it('cuts the decimals to the allowed maximum', () => {
    const el = fakeInput('1234,5678');
    fmtMoneyInput(el, 2);
    expect(el.value).toBe('1.234,56');
  });

  it('keeps no decimal part when decimals is 0', () => {
    const el = fakeInput('1234,99');
    fmtMoneyInput(el, 0);
    expect(el.value).toBe('1.234');
  });

  it('collapses a second comma', () => {
    const el = fakeInput('12,34,56');
    fmtMoneyInput(el, 2);
    expect(el.value).toBe('12,34');
  });

  it('keeps the caret on the same digit when editing in the middle', () => {
    const el = fakeInput('1.2934', 4);
    fmtMoneyInput(el, 0);
    expect(el.value).toBe('12.934');
    expect(el.selectionStart).toBe(4);
    expect(el.value.slice(0, el.selectionStart)).toBe('12.9');
  });

  it('typing at the end leaves the caret at the end', () => {
    const el = fakeInput('1234');
    fmtMoneyInput(el, 0);
    expect(el.value).toBe('1.234');
    expect(el.selectionStart).toBe(el.value.length);
  });

  it('a caret at the start does not move', () => {
    const el = fakeInput('1234', 0);
    fmtMoneyInput(el, 0);
    expect(el.selectionStart).toBe(0);
  });
});

describe('fmtMoneyInput edge cases', () => {
  it('collapses several commas into the first one', () => {
    const el = fakeInput('1,2,3');
    fmtMoneyInput(el, 2);
    expect(el.value).toBe('1,23');
  });
});

describe('a field with no digit', () => {
  it.each([',', '.', ',,', ' ', 'abc', '$ ,'])('%j is cleared, so it never reads as a zero amount', text => {
    const el = fakeInput(text);
    fmtMoneyInput(el, 2);
    expect(el.value).toBe('');
  });

  it('a zero typed on purpose is kept', () => {
    const el = fakeInput('0');
    fmtMoneyInput(el, 2);
    expect(el.value).toBe('0');
  });
});

describe('parseMoneyValue', () => {
  it('parses the controlled React input value', () => {
    expect(parseMoneyValue('1.234,56')).toBe(1234.56);
    expect(parseMoneyValue('1,5')).toBe(1.5);
  });

  it('returns 0 for empty or non-numeric input', () => {
    expect(parseMoneyValue('')).toBe(0);
    expect(parseMoneyValue('abc')).toBe(0);
  });

  it('reads the dot as a thousands separator, never as a decimal', () => {
    expect(parseMoneyValue('1.5')).toBe(15);
  });
});

describe('pastedAsLocalDecimal', () => {
  const pasteInto = (pasted: string, decimals: number) => {
    const el = fakeInput(pastedAsLocalDecimal(pasted) ?? '');
    fmtMoneyInput(el, decimals);
    return el.value;
  };

  it.each([
    ['1234.56', '1.234,56'],
    ['1,234.56', '1.234,56'],
    ['US$ 12.50', '12,50'],
    ['12.50 USD', '12,50'],
    ['$1,234.56', '1.234,56'],
    ['4123.456', '4.123,45'],
    ['0.123', '0,12'],
    ['0.5', '0,5'],
    [' 12.5 ', '12,5'],
    ['1.234', '1.234'],
    ['1.234.567', '1.234.567'],
    ['1,234,567', '1.234.567'],
    ['12.345,67', '12.345,67'],
    ['1234,56', '1.234,56'],
    ['1,234', '1,23'],
    ['00012', '12'],
    ['1234.5678', '1.234,56'],
    ['1.2345', '1,23'],
  ])('pastes %s as %s in a field with cents', (pasted, expected) => {
    expect(pasteInto(pasted, 2)).toBe(expected);
  });

  it.each([
    ['1.234', '1.234'],
    ['$1,234,567', '1.234.567'],
    ['12.50', '12'],
  ])('pastes %s as %s in a whole-peso field', (pasted, expected) => {
    expect(pasteInto(pasted, 0)).toBe(expected);
  });

  it('is the right amount once parsed', () => {
    expect(parseMoneyValue(pasteInto('US$ 12.50', 2))).toBe(12.5);
    expect(parseMoneyValue(pasteInto('$1,234.56', 2))).toBe(1234.56);
    expect(parseMoneyValue(pasteInto('4123.456', 2))).toBe(4123.45);
  });

  it('has nothing to paste without digits', () => {
    expect(pastedAsLocalDecimal('abc')).toBeNull();
    expect(pastedAsLocalDecimal('.,')).toBeNull();
  });
});

describe('typing a decimal point', () => {
  function typeChars(chars: string, decimals = 2) {
    const el = fakeInput('');
    for (const char of chars) {
      el.value += char;
      el.selectionStart = el.value.length;
      typedDotToComma(el, char, decimals);
      fmtMoneyInput(el, decimals);
    }
    return el.value;
  }

  it('reads 1250.50 as 1250,50 instead of 125.050', () => {
    expect(typeChars('1250.50')).toBe('1.250,50');
    expect(parseMoneyValue(typeChars('1250.50'))).toBe(1250.5);
  });

  it('keeps the Spanish comma and the first decimal separator only', () => {
    expect(typeChars('1250,5')).toBe('1.250,5');
    expect(typeChars('1.2.3')).toBe('1,23');
  });

  it('a dot typed in a whole-peso field or after a comma stays a dot for the mask to drop', () => {
    expect(typeChars('1250.5', 0)).toBe('12.505');
    expect(typeChars('1250,5.5')).toBe('1.250,55');
  });

  it('does nothing in a whole-peso field or when the character was not typed', () => {
    const el = fakeInput('1.250', 2);
    typedDotToComma(el, null, 2);
    expect(el.value).toBe('1.250');
  });
});
