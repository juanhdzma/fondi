import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SelectMenu } from './SelectMenu';

const options = [{ value: 'a', label: 'Alfa' }, { value: 'b', label: 'Beta' }];

describe('SelectMenu', () => {
  it('shows the label of the selected option', () => {
    expect(renderToStaticMarkup(<SelectMenu ariaLabel="Período" value="b" onChange={() => {}} options={options} />)).toContain('aria-label="Período: Beta"');
  });

  it('falls back to the first option when the value is unknown', () => {
    expect(renderToStaticMarkup(<SelectMenu ariaLabel="Período" value="z" onChange={() => {}} options={options} />)).toContain('aria-label="Período: Alfa"');
  });

  it('renders before the options have loaded instead of crashing', () => {
    expect(renderToStaticMarkup(<SelectMenu ariaLabel="Período" value="todo" onChange={() => {}} options={[]} />)).toContain('aria-label="Período: "');
  });
});
