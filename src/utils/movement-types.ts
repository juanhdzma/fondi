import { S, type Meta, type MovementTypeInfo } from '../state/state';

export const movementTypeInfo = (type: string) => S.meta.tipos.find(info => info.valor === type);

export const typeFormOptions = (tipos: readonly MovementTypeInfo[]) =>
  tipos.map(info => ({ value: info.valor, label: info.etiqueta, className: info.tono }));

export const typeFilterOptions = (tipos: readonly MovementTypeInfo[], all: Meta['filtro_tipos_todos']) =>
  [{ value: all.valor, label: all.etiqueta }, ...tipos.map(info => ({ value: info.valor, label: info.etiqueta_filtro }))];
