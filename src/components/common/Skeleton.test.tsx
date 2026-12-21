import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Skeleton } from './Skeleton';

describe('Skeleton', () => {
  it('sizes the placeholder with px numbers or percentages', () => {
    const html = renderToStaticMarkup(<Skeleton width="45%" height={11} top={8} round="lg" />);
    expect(html).toBe('<span class="skeleton" style="width:45%;height:11px;margin-top:8px;border-radius:12px"></span>');
  });

  it('omits the optional modifiers', () => {
    expect(renderToStaticMarkup(<Skeleton width={36} height={36} />)).toBe('<span class="skeleton" style="width:36px;height:36px"></span>');
  });

  it('rounds fully for pills', () => {
    expect(renderToStaticMarkup(<Skeleton width={80} height={36} round="full" />)).toContain('border-radius:18px');
  });
});
