import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Icon, ICON_NAMES } from './Icon';

describe('Icon', () => {
  it('renders every icon as a decorative svg with drawn shapes', () => {
    for (const name of ICON_NAMES) {
      const html = renderToStaticMarkup(<Icon name={name} />);
      expect(html).toContain('aria-hidden="true"');
      expect(html).toMatch(/<(path|circle|rect)/);
    }
  });

  it('applies the class and the stroke width', () => {
    const html = renderToStaticMarkup(<Icon name="check" className="ic" strokeWidth={2.4} />);
    expect(html).toContain('class="ic"');
    expect(html).toContain('stroke-width="2.4"');
  });
});
