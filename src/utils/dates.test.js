import { describe, expect, it } from 'vitest';
import { daysSince, fmtDateShort, freshness, greeting, monthYearParts, normDate, shiftToCurrentWeek, sortByDate, todayLocal } from './dates.js';

describe('greeting', () => {
  it('depends on the local hour', () => {
    expect(greeting(new Date(2026, 8, 26, 8))).toBe('Buenos días · sábado, 26 de septiembre');
    expect(greeting(new Date(2026, 8, 26, 15))).toMatch(/^Buenas tardes/);
    expect(greeting(new Date(2026, 8, 26, 21))).toMatch(/^Buenas noches/);
  });

  it.each([
    [11, 59, 'Buenos días'],
    [12, 0, 'Buenas tardes'],
    [18, 59, 'Buenas tardes'],
    [19, 0, 'Buenas noches'],
  ])('switches at the boundary: %i:%i is %s', (hour, minute, expected) => {
    expect(greeting(new Date(2026, 8, 26, hour, minute))).toMatch(new RegExp(`^${expected} ·`));
  });
});

describe('freshness', () => {
  const now = new Date(2026, 8, 26, 10);

  it('counts calendar days, not 24h blocks', () => {
    expect(daysSince('2026-09-25T23:50', now)).toBe(1);
    expect(daysSince('2026-09-26T08:00', now)).toBe(0);
  });

  it('describes the last valuation', () => {
    expect(freshness('2026-09-24T18:40', now)).toBe('Actualizado hace 2 días · última valuación 24 sep, 18:40');
    expect(freshness('2026-09-26', now)).toBe('Actualizado hoy · última valuación 26 sep');
  });
});

describe('shiftToCurrentWeek', () => {
  const rows = [{ fecha: '2026-09-21', valor: 1 }, { fecha: '2026-09-28', valor: 2 }];

  it('moves every date by whole weeks so the last one lands in the current week', () => {
    expect(shiftToCurrentWeek(rows, '2026-09-28', new Date(2026, 9, 10, 10))).toEqual([
      { fecha: '2026-09-28', valor: 1 },
      { fecha: '2026-10-05', valor: 2 },
    ]);
  });

  it('never moves dates backwards', () => {
    expect(shiftToCurrentWeek(rows, '2026-09-28', new Date(2026, 8, 20, 10))).toEqual(rows);
  });
});

describe('todayLocal', () => {
  it('uses the local day even after 19:00, when UTC is already tomorrow', () => {
    expect(todayLocal(new Date(2026, 8, 26, 23, 30))).toBe('2026-09-26');
    expect(todayLocal(new Date(2026, 0, 1, 0, 5))).toBe('2026-01-01');
  });

  it('keeps the local year across the year end (31 Dec 23:30 in Bogotá is already 1 Jan in UTC)', () => {
    expect(todayLocal(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31');
    expect(todayLocal(new Date(2027, 0, 1, 0, 30))).toBe('2027-01-01');
  });
});

describe('normDate', () => {
  it.each([
    ['2026-06-16 8:43', '2026-06-16T08:43'],
    ['2026-06-14T17:56', '2026-06-14T17:56'],
    ['2026-06-14 17:56:00', '2026-06-14T17:56'],
    ['2026-06-14', '2026-06-14'],
    ['5/3/2026', '2026-03-05'],
    ['05-03-2026 7:05', '2026-03-05T07:05'],
    ['  05/03/2026, 17:05 ', '2026-03-05T17:05'],
    ['', ''],
    [null, ''],
    [undefined, ''],
    ['no es fecha', 'no es fecha'],
  ])('normaliza %j a %j', (input, expected) => {
    expect(normDate(input)).toBe(expected);
  });
});

describe('fmtDateShort', () => {
  it('formats a real date ignoring the time', () => {
    expect(fmtDateShort('2026-06-14T17:56')).toBe('14 jun');
  });

  it('degrades on empty or invalid dates instead of printing Invalid Date', () => {
    expect(fmtDateShort('')).toBe('—');
    expect(fmtDateShort('basura')).toBe('—');
  });
});

describe('sortByDate', () => {
  it('orders ascending without mutating the input', () => {
    const rows = [{ fecha: '2026-03-01' }, { fecha: '2026-01-01T10:00' }, { fecha: '2026-01-01' }];
    expect(sortByDate(rows).map(row => row.fecha)).toEqual(['2026-01-01', '2026-01-01T10:00', '2026-03-01']);
    expect(rows[0].fecha).toBe('2026-03-01');
  });
});

describe('monthYearParts', () => {
  it('returns the capitalized short month and the year', () => {
    expect(monthYearParts('2026-01')).toEqual(['Ene', '2026']);
    expect(monthYearParts('2025-12')).toEqual(['Dic', '2025']);
  });
});
