export function fmtMoneyInput(el: HTMLInputElement, decimals: number) {
  // The caret is counted in digits and the decimal comma, not by index: thousand separators
  // shift the index while typing, and sending it to the end made mid-number edits impossible.
  const significant = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/[^\d,]/g, '').length;

  let raw = el.value.replace(/[^\d,]/g, '');
  const parts = raw.split(',');
  if (parts.length > 2) raw = parts[0] + ',' + parts.slice(1).join('');
  const intStr = (raw.split(',')[0] || '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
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

const ENGLISH_DECIMAL = /^\s*(\d{1,3}(,\d{3})+|\d+)\.\d{1,2}\s*$/;

// "1234.56" or "1,234.56" (pasted from a spreadsheet or another tool) would otherwise read as 123.456:
// a dot followed by one or two digits is a decimal, while a Spanish thousand separator is followed by three.
export function pastedAsLocalDecimal(text: string) {
  return ENGLISH_DECIMAL.test(text) ? text.trim().replace(/,/g, '').replace('.', ',') : null;
}
