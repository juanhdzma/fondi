import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Delta } from './Delta';

describe('Delta', () => {
  it('says whether the figure goes up or down, since the arrow is decorative', () => {
    expect(renderToStaticMarkup(<Delta value={1.234} />)).toContain('<span class="sr-only">Sube </span>1,23%');
    expect(renderToStaticMarkup(<Delta value={-2} />)).toContain('<span class="sr-only">Baja </span>2,00%');
  });

  it('draws no arrow and no direction word for zero', () => {
    const html = renderToStaticMarkup(<Delta value={0} />);
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('Sube');
    expect(html).toContain('p-delta zero');
  });

  it('a change that prints as 0,00% is zero, not "Sube 0,00%"', () => {
    const html = renderToStaticMarkup(<Delta value={0.004} />);
    expect(html).toContain('p-delta zero');
    expect(html).not.toContain('Sube');
  });

  it('renders nothing for a missing or non-finite value', () => {
    expect(renderToStaticMarkup(<Delta value={null} />)).toBe('');
    expect(renderToStaticMarkup(<Delta value={Infinity} />)).toBe('');
  });
});
