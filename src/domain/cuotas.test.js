import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_META, S } from '../state/state.js';
import { calcularCuotas, excedeSaldo, participacion, shareTolerance } from './cuotas.js';

afterEach(() => { S.meta = { ...DEFAULT_META }; });

describe('calcularCuotas', () => {
  it('primer aporte: cuota inicial de $1', () => {
    const r = calcularCuotas({ tipo: 'aporte', monto: 1000, valorFondo: 1000, cuotasActuales: 0 });
    expect(r.precioAntes).toBe(1);
    expect(r.cuotas).toBe(1000);
    expect(r.cuotasNuevas).toBe(1000);
    expect(r.precioDespues).toBe(1);
  });

  it('aporte sin ganancia previa: no mueve el precio de cuota', () => {
    const r = calcularCuotas({ tipo: 'aporte', monto: 500, valorFondo: 1500, cuotasActuales: 1000 });
    expect(r.precioAntes).toBe(1);
    expect(r.cuotas).toBe(500);
    expect(r.precioDespues).toBe(1);
  });

  it('no diluye: el que ya estaba conserva su valor cuando el fondo subió antes del aporte', () => {
    // 1000 cuotas valían $1200 (subió 20%) y entra alguien con $600.
    const r = calcularCuotas({ tipo: 'aporte', monto: 600, valorFondo: 1800, cuotasActuales: 1000 });

    expect(r.precioAntes).toBeCloseTo(1.2, 10);
    expect(r.cuotas).toBeCloseTo(500, 10);
    expect(r.precioDespues).toBeCloseTo(1.2, 10);
    // El viejo mantiene sus $1200 y el nuevo tiene exactamente lo que puso.
    expect(1000 * r.precioDespues).toBeCloseTo(1200, 10);
    expect(r.cuotas * r.precioDespues).toBeCloseTo(600, 10);
  });

  it('no regala ganancia usando el precio del último checkpoint (regresión de dilución)', () => {
    // Checkpoint viejo: precio 1.0. Real al momento del aporte: 1.2.
    const r = calcularCuotas({ tipo: 'aporte', monto: 600, valorFondo: 1800, cuotasActuales: 1000 });
    const cuotasSiUsaraCheckpointViejo = 600 / 1.0;

    expect(r.cuotas).toBeLessThan(cuotasSiUsaraCheckpointViejo);
  });

  it('retiro: resta cuotas y deja el precio igual', () => {
    const r = calcularCuotas({ tipo: 'retiro', monto: 600, valorFondo: 1200, cuotasActuales: 1500 });

    expect(r.precioAntes).toBeCloseTo(1.2, 10);
    expect(r.cuotas).toBeCloseTo(-500, 10);
    expect(r.cuotasNuevas).toBeCloseTo(1000, 10);
    expect(r.precioDespues).toBeCloseTo(1.2, 10);
  });

  it('retiro con monto negativo se normaliza al mismo resultado', () => {
    const positivo = calcularCuotas({ tipo: 'retiro', monto: 600, valorFondo: 1200, cuotasActuales: 1500 });
    const negativo = calcularCuotas({ tipo: 'retiro', monto: -600, valorFondo: 1200, cuotasActuales: 1500 });

    expect(negativo.cuotas).toBeCloseTo(positivo.cuotas, 10);
  });

  it('retiro total: sin cuotas restantes cae al precio base', () => {
    const r = calcularCuotas({ tipo: 'retiro', monto: 1000, valorFondo: 0, cuotasActuales: 1000 });

    expect(r.cuotasNuevas).toBeCloseTo(0, 10);
    expect(r.precioDespues).toBe(1);
  });
});

describe('calcularCuotas con retiro total', () => {
  it('quema exactamente las cuotas de la persona con el monto recibido', () => {
    const r = calcularCuotas({ tipo: 'retiro', monto: 1150, valorFondo: 760.5, cuotasActuales: 1664.37, cuotasRetiroTotal: 1000.37 });

    expect(r.cuotas).toBe(-1000.37);
    expect(r.precioAntes).toBeCloseTo(1150 / 1000.37, 10);
    expect(r.precioDespues).toBeCloseTo(760.5 / 664, 10);
  });

  it('el último en salir deja el fondo en 0 cuotas y precio base', () => {
    const r = calcularCuotas({ tipo: 'retiro', monto: 99.5, valorFondo: 0.5, cuotasActuales: 100, cuotasRetiroTotal: 100 });

    expect(r.cuotasNuevas).toBe(0);
    expect(r.precioDespues).toBe(1);
  });

  it('un residuo de cuotas cuenta como fondo vacío', () => {
    const r = calcularCuotas({ tipo: 'aporte', monto: 500, valorFondo: 500, cuotasActuales: 2e-13 });

    expect(r.precioAntes).toBe(1);
    expect(r.cuotas).toBe(500);
  });
});

describe('calcularCuotas en los límites de la tolerancia', () => {
  it('retiro total que deja 5e-7 cuotas las trata como fondo vacío', () => {
    const r = calcularCuotas({ tipo: 'retiro', monto: 100, valorFondo: 0, cuotasActuales: 100.0000005, cuotasRetiroTotal: 100 });
    expect(r.cuotasNuevas).toBe(0);
    expect(r.precioDespues).toBe(1);
  });

  it('retiro total que deja más que la tolerancia conserva el resto', () => {
    const r = calcularCuotas({ tipo: 'retiro', monto: 100, valorFondo: 50, cuotasActuales: 100.00002, cuotasRetiroTotal: 100 });
    expect(r.cuotasNuevas).toBeCloseTo(0.00002, 10);
  });

  it('un resto exactamente igual a la tolerancia no cuenta como cuotas', () => {
    S.meta = { ...S.meta, tolerancia_cuotas: 1 };
    expect(calcularCuotas({ tipo: 'retiro', monto: 10, valorFondo: 5, cuotasActuales: 11, cuotasRetiroTotal: 10 }).cuotasNuevas).toBe(0);
    expect(calcularCuotas({ tipo: 'retiro', monto: 10, valorFondo: 5, cuotasActuales: 12, cuotasRetiroTotal: 10 }).cuotasNuevas).toBe(2);
  });

  it('cuotas actuales exactamente en la tolerancia usan el precio base', () => {
    S.meta = { ...S.meta, tolerancia_cuotas: 1 };
    expect(calcularCuotas({ tipo: 'aporte', monto: 500, valorFondo: 3000, cuotasActuales: 1 }).precioAntes).toBe(1);
    expect(calcularCuotas({ tipo: 'aporte', monto: 500, valorFondo: 3000, cuotasActuales: 2 }).precioAntes).toBe(1250);
  });

  it('retiro total con 0 cuotas de la persona no divide por cero', () => {
    const r = calcularCuotas({ tipo: 'retiro', monto: 100, valorFondo: 500, cuotasActuales: 100, cuotasRetiroTotal: 0 });
    expect(r.precioAntes).toBe(0);
    expect(Number.isNaN(r.cuotas)).toBe(false);
    expect(Object.is(r.cuotas, -0) || r.cuotas === 0).toBe(true);
  });

  it('retiro total con monto negativo da lo mismo que con monto positivo', () => {
    const args = { tipo: 'retiro', valorFondo: 500, cuotasActuales: 1500, cuotasRetiroTotal: 1000 };
    const negativo = calcularCuotas({ ...args, monto: -1150 });
    expect(negativo).toEqual(calcularCuotas({ ...args, monto: 1150 }));
    expect(negativo.precioAntes).toBeCloseTo(1.15, 10);
  });
});

describe('shareTolerance', () => {
  it('lee la tolerancia de S.meta y la aplican los cálculos', () => {
    expect(shareTolerance()).toBe(1e-6);
    S.meta = { ...S.meta, tolerancia_cuotas: 1 };
    expect(shareTolerance()).toBe(1);
    expect(calcularCuotas({ tipo: 'aporte', monto: 500, valorFondo: 1500, cuotasActuales: 0.5 }).precioAntes).toBe(1);
    expect(excedeSaldo({ cuotas: -10.5, cuotasDisponibles: 10 })).toBe(false);
  });
});

describe('excedeSaldo', () => {
  it('un aporte nunca excede', () => {
    expect(excedeSaldo({ cuotas: 500, cuotasDisponibles: 0 })).toBe(false);
  });

  it('retiro dentro del saldo pasa', () => {
    expect(excedeSaldo({ cuotas: -300, cuotasDisponibles: 500 })).toBe(false);
  });

  it('retiro por más de lo que tiene la persona no pasa', () => {
    // El caso real: retirar 6000 en vez de 600 dejaría cuotas negativas sin forma de deshacerlo.
    expect(excedeSaldo({ cuotas: -5000, cuotasDisponibles: 500 })).toBe(true);
  });

  it('retiro total pasa aunque el redondeo deje un residuo mínimo', () => {
    expect(excedeSaldo({ cuotas: -1000.0000004, cuotasDisponibles: 1000 })).toBe(false);
    expect(excedeSaldo({ cuotas: -500.0000005, cuotasDisponibles: 500 })).toBe(false);
  });

  it('un excedente por encima de la tolerancia sí se rechaza', () => {
    expect(excedeSaldo({ cuotas: -500.00002, cuotasDisponibles: 500 })).toBe(true);
    expect(excedeSaldo({ cuotas: -1000.000002, cuotasDisponibles: 1000 })).toBe(true);
  });

  it('en el límite exacto de la tolerancia todavía pasa', () => {
    S.meta = { ...S.meta, tolerancia_cuotas: 1 };
    expect(excedeSaldo({ cuotas: -11, cuotasDisponibles: 10 })).toBe(false);
    expect(excedeSaldo({ cuotas: -11.5, cuotasDisponibles: 10 })).toBe(true);
  });
});

describe('participacion', () => {
  it('recalcula el % con las cuotas nuevas en ambos lados', () => {
    const { antes, despues } = participacion({ cuotasPersona: 300, cuotasTotal: 1000, cuotasMovimiento: 500 });
    expect(antes).toBeCloseTo(30, 10);
    expect(despues).toBeCloseTo(800 / 1500 * 100, 10);
  });

  it('un retiro total deja a la persona en 0%', () => {
    expect(participacion({ cuotasPersona: 200, cuotasTotal: 1000, cuotasMovimiento: -200 }).despues).toBe(0);
  });

  it('una persona con cuotas negativas cuenta como 0% y no resta del total', () => {
    expect(participacion({ cuotasPersona: -50, cuotasTotal: 1000, cuotasMovimiento: 0 }).antes).toBe(0);
  });

  it('sin cuotas en circulación no divide por cero', () => {
    expect(participacion({ cuotasPersona: 0, cuotasTotal: 0, cuotasMovimiento: 0 })).toEqual({ antes: 0, despues: 0 });
  });
});
