import { describe, expect, it } from 'vitest';
import { typeFilterOptions, typeFormOptions } from './movement-types';

const tipos = [
  { valor: 'aporte', etiqueta: 'Aporte', etiqueta_filtro: 'Aportes', requiere_conversion: true, permite_retiro_total: false },
  { valor: 'retiro', etiqueta: 'Retiro', etiqueta_filtro: 'Retiros', requiere_conversion: false, permite_retiro_total: true },
];

describe('movement type options', () => {
  it('builds the form options from the backend labels, tagging each with its value as class', () => {
    expect(typeFormOptions(tipos)).toEqual([
      { value: 'aporte', label: 'Aporte', className: 'aporte' },
      { value: 'retiro', label: 'Retiro', className: 'retiro' },
    ]);
  });

  it('adds the catch-all to the filter options and uses the plural labels', () => {
    expect(typeFilterOptions(tipos, { valor: 'all', etiqueta: 'Todos' })).toEqual([
      { value: 'all', label: 'Todos' },
      { value: 'aporte', label: 'Aportes' },
      { value: 'retiro', label: 'Retiros' },
    ]);
  });
});
