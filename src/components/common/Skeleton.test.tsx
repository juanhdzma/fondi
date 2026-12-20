import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Skeleton } from './Skeleton';

describe('Skeleton', () => {
  it('maps sizes to css classes instead of inline styles', () => {
    const html = renderToStaticMarkup(<Skeleton width="45%" height={11} top={8} round="lg" />);
    expect(html).toBe('<span class="skeleton sk-w-45p sk-h-11 sk-mt-8 sk-round-lg"></span>');
    expect(html).not.toContain('style=');
  });

  it('omits the optional modifiers', () => {
    expect(renderToStaticMarkup(<Skeleton width={36} height={36} />)).toBe('<span class="skeleton sk-w-36 sk-h-36"></span>');
  });
});
