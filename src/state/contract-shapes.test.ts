import { describe, expect, it } from 'vitest';
import shapesText from '../../backend/tests/fixtures/contract-shapes.json?raw';
import { EMPTY_FUND, EMPTY_HERO_RANGE, EMPTY_META, EMPTY_SUMMARY } from './state';

const shapes = JSON.parse(shapesText) as Record<string, string[]>;
const keys = (value: object) => Object.keys(value).sort();

describe('the empty snapshots mirror what the backend sends', () => {
  it.each([
    ['fondo', EMPTY_FUND],
    ['meta', EMPTY_META],
    ['resumen', EMPTY_SUMMARY],
    ['hero_range', EMPTY_HERO_RANGE],
  ])('%s has the same keys as its endpoint', (name, empty) => {
    expect(keys(empty)).toEqual(shapes[name]);
  });
});
