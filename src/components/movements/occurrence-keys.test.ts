import { describe, expect, it } from 'vitest';
import { withOccurrenceKeys } from './occurrence-keys';

const m = (persona: string, tipo: string, monto: number, fecha: string) => ({ persona, tipo, monto, fecha });

describe('withOccurrenceKeys', () => {
  it('keeps keys stable and unique, numbering only exact duplicates', () => {
    const a = m('Ana', 'aporte', 100, '2026-01-01');
    const rows = withOccurrenceKeys([a, { ...a }, m('Ana', 'retiro', 100, '2026-01-01'), { ...a }]);
    const keys = rows.map(r => r.key);
    expect(new Set(keys).size).toBe(4);
    expect(keys[0]).toBe('2026-01-01|Ana|aporte|100');
    expect(keys[1]).toBe('2026-01-01|Ana|aporte|100#1');
    expect(keys[3]).toBe('2026-01-01|Ana|aporte|100#2');
    expect(withOccurrenceKeys([a]).map(r => r.key)[0]).toBe(keys[0]);
  });
});
