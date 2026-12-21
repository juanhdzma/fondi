import { afterEach, describe, expect, it, vi } from 'vitest';
import { S } from '../state/state';
import { fmtDateShort, fmtDay, greeting, localNow, todayLocal } from './dates';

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

describe('fmtDateShort', () => {
  it('formats a real date ignoring the time', () => {
    expect(fmtDateShort('2026-06-14T17:56')).toBe('14 jun');
  });

  it.each(['2026-06-16 8:43', '2026-06-16T08:43:30', '2026-06-16'])('reads the day of %s, including legacy rows with a one-digit hour', input => {
    expect(fmtDateShort(input)).toBe('16 jun');
  });

  it('degrades on empty or invalid dates instead of printing Invalid Date', () => {
    expect(fmtDateShort('')).toBe('—');
    expect(fmtDateShort('basura')).toBe('—');
  });
});

describe('localNow', () => {
  it('falls back to the browser clock when the backend has not answered yet', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 1, 10, 30) });
    try {
      expect(localNow()).toEqual({ day: '2026-06-01', time: '10:30' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('localNow with one-digit parts', () => {
  it('pads hour, minute, month and day so the time input and the date stay valid', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 0, 2, 3, 4) });
    try {
      expect(localNow()).toEqual({ day: '2026-01-02', time: '03:04' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('localNow with the backend clock', () => {
  afterEach(() => { S.ahora = ''; });

  it('prefills with the backend "now" so a browser ahead of Colombia never sends a future date', () => {
    S.ahora = '2026-06-10T09:30';
    expect(localNow()).toEqual({ day: '2026-06-10', time: '09:30' });
  });
});

describe('fmtDay', () => {
  it('prints day and month, and a dash for an invalid date', () => {
    expect(fmtDay(new Date(2026, 0, 5))).toBe('5 ene');
    expect(fmtDay(new Date(NaN))).toBe('—');
  });
});
