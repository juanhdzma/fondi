import { describe, expect, it } from 'vitest';
import { typeFilterOptions, typeFormOptions } from './movement-types';

describe('movement type options', () => {
  it('builds the form selector from the types the backend reports', () => {
    expect(typeFormOptions(['aporte', 'retiro'])).toEqual([
      { value: 'aporte', label: 'Aporte', className: 'aporte' },
      { value: 'retiro', label: 'Retiro', className: 'retiro' },
    ]);
    expect(typeFormOptions(['retiro']).map(option => option.value)).toEqual(['retiro']);
  });

  it('prepends "Todos" to the filter and uses plural labels', () => {
    expect(typeFilterOptions(['aporte', 'retiro'])).toEqual([
      { value: 'all', label: 'Todos' },
      { value: 'aporte', label: 'Aportes' },
      { value: 'retiro', label: 'Retiros' },
    ]);
  });
});
