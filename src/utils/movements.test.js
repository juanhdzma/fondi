import { describe, expect, it } from 'vitest';
import { todayLocal } from './dates.js';
import { filterMovements, groupByMonth, withOccurrenceKeys } from './movements.js';

const m = (persona, tipo, monto, fecha) => ({ persona, tipo, monto, fecha });
const movs = [
  m('Sofía', 'aporte', 1500, '2026-01-10T10:00'),
  m('Luis', 'retiro', 300, '2026-09-05T18:00'),
  m('Ana', 'aporte', 800, '2026-05-16T18:00'),
];
const now = new Date(2026, 8, 26);

describe('filterMovements', () => {
  it('sorts newest first', () => {
    expect(filterMovements(movs).map(x => x.persona)).toEqual(['Luis', 'Ana', 'Sofía']);
  });

  it('filters by person and type', () => {
    expect(filterMovements(movs, { person: 'Ana' })).toHaveLength(1);
    expect(filterMovements(movs, { type: 'retiro' }).map(x => x.persona)).toEqual(['Luis']);
  });

  it('searches names without accents and amounts without separators', () => {
    expect(filterMovements(movs, { query: 'sofia' })[0].persona).toBe('Sofía');
    expect(filterMovements(movs, { query: '1.500' })[0].persona).toBe('Sofía');
  });

  it('limits to the chosen period', () => {
    expect(filterMovements(movs, { period: '3m', now }).map(x => x.persona)).toEqual(['Luis']);
  });
});

describe('filterMovements period boundaries', () => {
  const daysAgo = days => todayLocal(new Date(2026, 8, 26 - days));
  const only = (period, days) => filterMovements([m('Ana', 'aporte', 100, `${daysAgo(days)}T09:00`)], { period, now }).length;

  it.each([
    ['30d', 30, 30],
    ['3m', 91, 91],
    ['6m', 182, 182],
    ['1a', 365, 365],
  ])('%s includes a movement exactly %i days old and excludes one a day older', (period, days) => {
    expect(only(period, days)).toBe(1);
    expect(only(period, days + 1)).toBe(0);
  });

  it('"todo" keeps arbitrarily old movements', () => {
    expect(only('todo', 5000)).toBe(1);
  });

  it('a numeric query with no matching amount returns nothing', () => {
    expect(filterMovements(movs, { query: '999' })).toEqual([]);
  });

  it('a numeric query does not match names and a name query does not match amounts', () => {
    expect(filterMovements(movs, { query: 'ana' }).map(x => x.persona)).toEqual(['Ana']);
    expect(filterMovements(movs, { query: '800' }).map(x => x.persona)).toEqual(['Ana']);
  });
});

describe('groupByMonth', () => {
  it('groups consecutive movements by month', () => {
    const groups = groupByMonth(filterMovements(movs));
    expect(groups.map(g => g.key)).toEqual(['2026-09', '2026-05', '2026-01']);
    expect(groups[0].items).toHaveLength(1);
  });
});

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
