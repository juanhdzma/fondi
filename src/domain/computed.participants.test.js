import { describe, expect, it } from 'vitest';
import { S } from '../state/state.js';
import { PARTICIPANT_COLORS } from '../state/config.js';
import {
  latest, precioCuota, cuotasCirc, participantesActivos, participantesTodos, participanteOculto,
  participantesVisiblesActivos, estadoParticipante, participanteColor,
} from './computed.js';
import { mov, resetState } from './test-utils.js';

resetState();

describe('latest / precioCuota / cuotasCirc', () => {
  it('sin historial: precio de cuota inicial de $1', () => {
    expect(latest()).toBe(null);
    expect(precioCuota()).toBe(1);
  });

  it('toma la última valuación del historial', () => {
    S.historial = [
      { fecha: '2026-01-01', valor_total: 1000, precio_cuota: 1, cuotas_circ: 1000, trm: 4000 },
      { fecha: '2026-02-01', valor_total: 1200, precio_cuota: 1.2, cuotas_circ: 1000, trm: 4000 },
    ];
    expect(latest().fecha).toBe('2026-02-01');
    expect(precioCuota()).toBe(1.2);
  });

  it('una valuación en 0 no se disfraza de cuota a $1', () => {
    // Solo llega por import; devolver 1 ahí inventaba valor para cuotas que no lo tienen.
    S.historial = [{ fecha: '2026-01-01', valor_total: 0, precio_cuota: 0, cuotas_circ: 1000, trm: 4000 }];
    expect(precioCuota()).toBe(0);
  });

  it('las cuotas en circulación son la suma de los movimientos, retiros incluidos', () => {
    S.movimientos = [
      mov('Ana', 'aporte', 1000, 1000, '2026-01-01'),
      mov('Luis', 'aporte', 500, 500, '2026-01-02'),
      mov('Ana', 'retiro', 200, -200, '2026-01-03'),
    ];
    expect(cuotasCirc()).toBe(1300);
  });
});

describe('participantesActivos', () => {
  it('la última acción por nombre gana', () => {
    S.participantesLog = [
      { fecha: '2026-01-01', nombre: 'Ana', accion: 'agregar' },
      { fecha: '2026-02-01', nombre: 'Luis', accion: 'agregar' },
      { fecha: '2026-03-01', nombre: 'Luis', accion: 'quitar' },
    ];
    expect(participantesActivos()).toEqual(['Ana']);
  });

  it('ordena por fecha y no por el orden de las filas', () => {
    // Después de un import el orden es el del xlsx: un "quitar" viejo debajo de un "agregar"
    // nuevo sacaba de la lista a alguien que sí está activo.
    S.participantesLog = [
      { fecha: '2026-06-01', nombre: 'Ana', accion: 'agregar' },
      { fecha: '2026-03-01', nombre: 'Ana', accion: 'quitar' },
    ];
    expect(participantesActivos()).toEqual(['Ana']);
  });

  it('un quitar más nuevo gana aunque llegue primero en las filas', () => {
    S.participantesLog = [
      { fecha: '2026-06-01', nombre: 'Ana', accion: 'quitar' },
      { fecha: '2026-03-01', nombre: 'Ana', accion: 'agregar' },
    ];
    expect(participantesActivos()).toEqual([]);
  });

  it('reingreso después de un quitar', () => {
    S.participantesLog = [
      { fecha: '2026-01-01', nombre: 'Ana', accion: 'agregar' },
      { fecha: '2026-02-01', nombre: 'Ana', accion: 'quitar' },
      { fecha: '2026-03-01', nombre: 'Ana', accion: 'agregar' },
    ];
    expect(participantesActivos()).toEqual(['Ana']);
  });
});

describe('participantesTodos', () => {
  it('incluye a quien fue quitado pero tiene movimientos', () => {
    S.participantesLog = [
      { fecha: '2026-01-01', nombre: 'Ana', accion: 'agregar' },
      { fecha: '2026-01-01', nombre: 'Luis', accion: 'agregar' },
      { fecha: '2026-02-01', nombre: 'Luis', accion: 'quitar' },
    ];
    S.movimientos = [mov('Luis', 'aporte', 500, 500, '2026-01-05')];

    expect(participantesActivos()).toEqual(['Ana']);
    expect(participantesTodos()).toEqual(['Ana', 'Luis']);
  });

  it('no repite a alguien activo que además tiene movimientos', () => {
    S.participantesLog = [{ fecha: '2026-01-01', nombre: 'Ana', accion: 'agregar' }];
    S.movimientos = [
      mov('Ana', 'aporte', 500, 500, '2026-01-05'),
      mov('Ana', 'aporte', 300, 300, '2026-01-06'),
    ];
    expect(participantesTodos()).toEqual(['Ana']);
  });

  it('oculta a la persona de resumen y movimientos sin quitarla', () => {
    S.participantesLog = [
      { fecha: '2026-01-01', nombre: 'Ana', accion: 'agregar' },
      { fecha: '2026-01-02', nombre: 'Ana', accion: 'ocultar' },
    ];
    S.movimientos = [mov('Ana', 'aporte', 500, 500, '2026-01-01')];

    expect(participantesActivos()).toEqual(['Ana']);
    expect(participanteOculto('Ana')).toBe(true);
    expect(participantesVisiblesActivos()).toEqual([]);
    expect(participantesTodos()).toEqual([]);
  });

  it('un mostrar posterior revierte el ocultar aunque el log llegue desordenado y se reasigne', () => {
    S.participantesLog = [
      { fecha: '2026-01-03', nombre: 'Ana', accion: 'mostrar' },
      { fecha: '2026-01-02', nombre: 'Ana', accion: 'ocultar' },
      { fecha: '2026-01-01', nombre: 'Ana', accion: 'agregar' },
    ];
    expect(participanteOculto('Ana')).toBe(false);
    S.participantesLog = [...S.participantesLog, { fecha: '2026-01-04', nombre: 'Ana', accion: 'ocultar' }];
    expect(participanteOculto('Ana')).toBe(true);
  });
});

describe('estadoParticipante', () => {
  it('nuevo: sin movimientos', () => {
    expect(estadoParticipante('Ana')).toEqual({ estado: 'nuevo', aportes: 0, desde: '', ultimoRetiro: '' });
  });

  it('activo: cuenta aportes y toma la primera fecha aunque lleguen desordenados', () => {
    S.movimientos = [mov('Ana', 'aporte', 200, 200, '2026-03-01'), mov('Ana', 'aporte', 100, 100, '2026-01-01'), mov('Ana', 'retiro', 50, -50, '2026-04-01')];
    expect(estadoParticipante('Ana')).toEqual({ estado: 'activo', aportes: 2, desde: '2026-01-01', ultimoRetiro: '2026-04-01' });
  });

  it('cerrado: retiró todas sus cuotas', () => {
    S.movimientos = [mov('Ana', 'aporte', 100, 100, '2026-01-01'), mov('Ana', 'retiro', 110, -100, '2026-08-28')];
    expect(estadoParticipante('Ana')).toMatchObject({ estado: 'cerrado', ultimoRetiro: '2026-08-28' });
  });
});

describe('estadoParticipante usa la tolerancia de S.meta', () => {
  it('residuo bajo la tolerancia cuenta como cerrado y sobre ella como activo', () => {
    S.movimientos = [mov('Ana', 'aporte', 100, 100, '2026-01-01'), mov('Ana', 'retiro', 100, -99.9999995, '2026-02-01')];
    expect(estadoParticipante('Ana').estado).toBe('cerrado');
    S.meta = { ...S.meta, tolerancia_cuotas: 1e-9 };
    expect(estadoParticipante('Ana').estado).toBe('activo');
  });
});

describe('estadoParticipante en el borde de la tolerancia', () => {
  it.each([
    [1e-6, 'cerrado'],
    [5e-7, 'cerrado'],
    [0, 'cerrado'],
    [2e-6, 'activo'],
  ])('con %s cuotas restantes está %s', (restantes, estado) => {
    S.movimientos = [mov('Ana', 'aporte', 100, restantes + 100, '2026-01-01'), mov('Ana', 'retiro', 100, -100, '2026-02-01')];
    expect(estadoParticipante('Ana').estado).toBe(estado);
  });

  it('exactamente la tolerancia cuenta como cerrado y un poco más como activo', () => {
    S.movimientos = [mov('Ana', 'aporte', 1, 1e-6, '2026-01-01')];
    expect(estadoParticipante('Ana').estado).toBe('cerrado');
    S.movimientos = [mov('Ana', 'aporte', 1, 1.5e-6, '2026-01-01')];
    expect(estadoParticipante('Ana').estado).toBe('activo');
  });

  it('un solo movimiento que deja cuotas 0 también es cerrado, no nuevo', () => {
    S.movimientos = [mov('Ana', 'retiro', 50, -50, '2026-01-01'), mov('Ana', 'aporte', 50, 50, '2026-01-02')];
    expect(estadoParticipante('Ana')).toMatchObject({ estado: 'cerrado', aportes: 1 });
  });
});

describe('participanteColor', () => {
  const setup = names => {
    S.participantesLog = names.map(([nombre]) => ({ fecha: '2026-01-01', nombre, accion: 'agregar' }));
    S.movimientos = names.map(([nombre, cuotas]) => mov(nombre, 'aporte', cuotas, cuotas, '2026-01-02'));
  };

  it('asigna los colores por orden de cuotas, de mayor a menor', () => {
    setup([['Ana', 500], ['Luis', 1000]]);
    expect(participanteColor('Luis')).toBe(PARTICIPANT_COLORS[0]);
    expect(participanteColor('Ana')).toBe(PARTICIPANT_COLORS[1]);
  });

  it('da la vuelta a la paleta con más participantes que colores', () => {
    const names = Array.from({ length: PARTICIPANT_COLORS.length + 1 }, (_, index) => [`P${index}`, 1000 - index]);
    setup(names);
    expect(participanteColor(`P${PARTICIPANT_COLORS.length}`)).toBe(PARTICIPANT_COLORS[0]);
    expect(participanteColor('P1')).toBe(PARTICIPANT_COLORS[1]);
  });

  it('un nombre desconocido recibe el primer color', () => {
    setup([['Ana', 500]]);
    expect(participanteColor('Nadie')).toBe(PARTICIPANT_COLORS[0]);
  });

  it('recalcula cuando cambian los movimientos y reutiliza el mapa mientras no cambian', () => {
    setup([['Ana', 500], ['Luis', 1000]]);
    expect(participanteColor('Luis')).toBe(PARTICIPANT_COLORS[0]);
    expect(participanteColor('Luis')).toBe(PARTICIPANT_COLORS[0]);
    S.movimientos = [...S.movimientos, mov('Ana', 'aporte', 2000, 2000, '2026-01-03')];
    expect(participanteColor('Ana')).toBe(PARTICIPANT_COLORS[0]);
    expect(participanteColor('Luis')).toBe(PARTICIPANT_COLORS[1]);
  });
});
