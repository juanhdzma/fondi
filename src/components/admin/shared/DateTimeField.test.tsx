import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DateTimeField } from './DateTimeField';
import type { DateTimePick } from './useDateTimePick';

const pick = (mode: 'now' | 'custom') => ({
  mode, setMode: () => {}, date: '2026-06-01', setDate: () => {}, time: '10:30', shownTime: '10:30', setTime: () => {}, fecha: undefined, error: '', reset: () => {},
}) as DateTimePick;

describe('DateTimeField', () => {
  it('is closed in "now" mode, so a fresh form never shows a stale custom date', () => {
    const html = renderToStaticMarkup(<DateTimeField pick={pick('now')} />);
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html).toContain('Cambiar fecha y hora');
  });

  it('is open exactly while the custom date is the one that will be sent', () => {
    const html = renderToStaticMarkup(<DateTimeField pick={pick('custom')} />);
    expect(html).toMatch(/<details[^>]* open/);
    expect(html).toContain('Fecha personalizada');
  });
});
