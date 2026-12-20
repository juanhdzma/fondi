import { S } from '../../state/state.js';

export const rangeInfo = (range: string) => S.meta.rangos_hero.find(info => info.valor === range);

export const rangeLabel = (range: string) => rangeInfo(range)?.etiqueta ?? range;
