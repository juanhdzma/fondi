export function fmtMoneyInput(el: HTMLInputElement, decimals: number) {
  // The caret is counted in digits and the decimal comma, not by index: thousand separators
  // shift the index while typing, and sending it to the end made mid-number edits impossible.
  const significant = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/[^\d,]/g, '').length;

  let raw = el.value.replace(/[^\d,]/g, '');
  const parts = raw.split(',');
  if (parts.length > 2) raw = parts[0] + ',' + parts.slice(1).join('');
  if (!/\d/.test(raw)) {
    el.value = '';
    return;
  }
  const whole = (raw.split(',')[0] || '').replace(/^0+(?=\d)/, '');
  const intStr = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decStr = decimals > 0 && raw.includes(',') ? ',' + (raw.split(',')[1] || '').slice(0, decimals) : '';
  el.value = intStr + decStr;

  let pos = 0;
  for (let seen = 0; pos < el.value.length && seen < significant; pos++) {
    if (el.value[pos] !== '.') seen++;
  }
  el.setSelectionRange(pos, pos);
}

// A keyboard with a decimal point (English region) types "." where es-CO types ",": left alone, "1250.50"
// lost the point and read as 125.050. Only the typed character counts: the thousands dots the mask
// inserts itself are never "typed".
export function typedDotToComma(el: HTMLInputElement, typed: string | null, decimals: number) {
  if (typed !== '.' || decimals === 0 || el.value.includes(',')) return;
  const at = (el.selectionStart ?? el.value.length) - 1;
  if (el.value[at] !== '.') return;
  el.value = `${el.value.slice(0, at)},${el.value.slice(at + 1)}`;
  el.setSelectionRange(at + 1, at + 1);
}

export function parseMoneyValue(value: string) {
  const raw = value.replace(/\./g, '').replace(',', '.');
  return parseFloat(raw) || 0;
}

const digitsOf = (text: string) => text.replace(/\D/g, '');

// A pasted amount comes from a spreadsheet, a bank page or a chat, in either convention. The last separator
// is the decimal one when both kinds appear; a lone comma is the es-CO decimal; dots repeated or followed by
// exactly three digits after 1-3 leading digits are thousands ("1.234"), anything else ("4123.456", "0.123",
// "12.50") is a decimal point. Symbols and letters ("US$ 12.50 USD") are dropped.
export function pastedAsLocalDecimal(text: string) {
  const amount = text.replace(/[^\d.,]/g, '');
  if (!/\d/.test(amount)) return null;
  const dots = amount.split('.').length - 1;
  const commas = amount.split(',').length - 1;
  const lastDot = amount.lastIndexOf('.');
  const lastComma = amount.lastIndexOf(',');
  let decimalAt = -1;
  if (dots && commas) decimalAt = Math.max(lastDot, lastComma);
  else if (commas === 1) decimalAt = lastComma;
  else if (dots === 1) {
    const thousands = /^[1-9]\d{0,2}$/.test(amount.slice(0, lastDot)) && amount.length - lastDot - 1 === 3;
    if (!thousands) decimalAt = lastDot;
  }
  if (decimalAt < 0) return digitsOf(amount);
  return `${digitsOf(amount.slice(0, decimalAt))},${digitsOf(amount.slice(decimalAt + 1))}`;
}
