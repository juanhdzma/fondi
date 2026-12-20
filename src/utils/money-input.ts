export function fmtMoneyInput(el: HTMLInputElement, decimals: number) {
  // The caret is counted in digits and the decimal comma, not by index: thousand separators
  // shift the index while typing, and sending it to the end made mid-number edits impossible.
  const significant = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/[^\d,]/g, '').length;

  let raw = el.value.replace(/[^\d,]/g, '');
  const parts = raw.split(',');
  if (parts.length > 2) raw = parts[0] + ',' + parts.slice(1).join('');
  const intStr = (raw.split(',')[0] || '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decStr = raw.includes(',') ? ',' + (raw.split(',')[1] || '').slice(0, decimals) : '';
  el.value = intStr + decStr;

  let pos = 0;
  for (let seen = 0; pos < el.value.length && seen < significant; pos++) {
    if (el.value[pos] !== '.') seen++;
  }
  el.setSelectionRange(pos, pos);
}

export function parseMoneyValue(value: string) {
  const raw = value.replace(/\./g, '').replace(',', '.');
  return parseFloat(raw) || 0;
}
