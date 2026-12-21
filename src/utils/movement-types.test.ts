import { describe, expect, it } from 'vitest';
import { typeFilterOptions, typeFormOptions } from './movement-types';

const tipos = [
  { valor: 'aporte', etiqueta: 'Aporte', etiqueta_filtro: 'Aportes', requiere_conversion: true, permite_retiro_total: false, tono: 'pos' as const },
  { valor: 'retiro', etiqueta: 'Retiro', etiqueta_filtro: 'Retiros', requiere_conversion: false, permite_retiro_total: true, tono: 'neg' as const },
];

describe('movement type options', () => {
  it('builds the form options from the backend labels, tagging each with its tone as class', () => {
    expect(typeFormOptions(tipos)).toEqual([
      { value: 'aporte', label: 'Aporte', className: 'pos' },
      { value: 'retiro', label: 'Retiro', className: 'neg' },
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
