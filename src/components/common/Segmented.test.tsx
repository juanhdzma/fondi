import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Segmented } from './Segmented';

const options = [{ value: 'a', label: 'Alfa' }, { value: 'b', label: 'Beta', className: 'extra' }];

describe('Segmented', () => {
  it('marks only the selected option and renders the selection pill once', () => {
    const html = renderToStaticMarkup(<Segmented options={options} value="b" onChange={() => {}} layoutId="t" ariaLabel="Tipo" className="mov-type" />);
    expect(html).toContain('class="segmented mov-type" role="group" aria-label="Tipo"');
    expect(html).toContain('aria-pressed="true"');
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(1);
    expect(html.match(/control-selection/g)).toHaveLength(1);
    expect(html).toContain('class="segmented-btn extra sel"');
  });

  it('uses the pills classes and per-option aria labels', () => {
    const html = renderToStaticMarkup(
      <Segmented variant="pills" options={[{ value: 'x', label: '1S', ariaLabel: 'Una semana', extra: <small>+1%</small> }]} value="x" onChange={() => {}} layoutId="p" />,
    );
    expect(html).toContain('class="range-pills"');
    expect(html).toContain('class="range-pill active"');
    expect(html).toContain('aria-label="Una semana"');
    expect(html).toContain('<small>+1%</small>');
  });
});
