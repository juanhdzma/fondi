import { afterEach, describe, expect, it } from 'vitest';
import cases from '../../backend/tests/fixtures/cuotas-cases.json';
import { DEFAULT_META, S } from '../state/state.js';
import { calcularCuotas } from './cuotas.js';

afterEach(() => { S.meta = { ...DEFAULT_META }; });

const FIELDS = { precio_antes: 'precioAntes', cuotas: 'cuotas', cuotas_nuevas: 'cuotasNuevas', precio_despues: 'precioDespues' };
const toNumber = (value) => (value === 'Infinity' ? Infinity : value);

function run(c) {
  S.meta = { ...DEFAULT_META, tolerancia_cuotas: c.tolerancia };
  return calcularCuotas({
    tipo: c.tipo, monto: c.monto, valorFondo: c.valor_fondo, cuotasActuales: c.cuotas_actuales,
    cuotasRetiroTotal: c.cuotas_retiro_total ?? undefined,
  });
}

function expectClose(actual, expected) {
  if (!Number.isFinite(expected)) return expect(actual).toBe(expected);
  const margin = Math.max(Math.abs(expected) * 1e-9, 1e-12);
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(margin);
}

describe('calcularCuotas parity with the backend fixture', () => {
  for (const c of cases.cases.filter((x) => !x.error)) {
    it(c.name, () => {
      const result = run(c);
      for (const [field, key] of Object.entries(FIELDS)) expectClose(result[key], c.expected[field]);
    });
  }
});

describe('known divergences: the backend raises, the front returns a result', () => {
  for (const c of cases.cases.filter((x) => x.error)) {
    it(c.name, () => {
      const result = run(c);
      for (const [field, expected] of Object.entries(c.js_expected)) {
        expectClose(result[FIELDS[field] ?? field], toNumber(expected));
      }
    });
  }
});
