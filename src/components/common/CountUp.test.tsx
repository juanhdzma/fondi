import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CountUp } from './CountUp';

describe('CountUp', () => {
  it('starts the visual count at zero but gives a screen reader the real value from the first paint', () => {
    const html = renderToStaticMarkup(<CountUp value={1234} format={value => `US$ ${Math.round(value)}`} />);
    expect(html).toContain('<span aria-hidden="true">US$ 0</span>');
    expect(html).toContain('<span class="sr-only">US$ 1234</span>');
  });
});
