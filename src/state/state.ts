const MOVEMENT_TYPES = ['aporte', 'retiro'] as const;
const PARTICIPANT_ACTIONS = ['agregar', 'quitar', 'ocultar', 'mostrar'] as const;

export type MovementType = (typeof MOVEMENT_TYPES)[number];
export type ParticipantAction = (typeof PARTICIPANT_ACTIONS)[number];

export type FundSnapshot = {
  fecha: string;
  valor_total: number;
  precio_cuota: number;
  cuotas_circ: number;
  trm: number;
};

export type Movement = {
  fecha: string;
  persona: string;
  tipo: MovementType;
  monto: number;
  precio_cuota_dia: number;
  cuotas: number;
  monto_cop: number;
  trm_dia: number;
};

export type Meta = {
  tipos: MovementType[];
  acciones: ParticipantAction[];
  tolerancia_cuotas: number;
  auth_max_fails: number;
  auth_window_s: number;
  trm_desviacion_aviso: number;
  periodos_movimientos: Array<[string, string]>;
  periodos_grafica: Array<[Period, string]>;
};

export type Period = 'week' | 'month' | 'year';

export type Participant = {
  nombre: string;
  activo: boolean;
  oculto: boolean;
  cuotas: number;
  valor_actual: number;
  posicion: number | null;
};

export type MovementRow = Movement & { saldo_pct: number | null };

export type MovementsView = {
  participantes: Array<{ nombre: string; activo: boolean }>;
  grupos: Array<{ mes: string; items: MovementRow[] }>;
};

export type PeriodPointData = {
  fecha: string;
  valor: number;
  invertido: number;
  aportado_cop: number;
  trm: number;
  inicio: string;
  periodo: number;
  periodo_cop: number;
  periodo_pct: number | null;
  periodo_cop_pct: number | null;
  aporte: number;
  first: boolean;
  gap: boolean;
  span: number;
  actual: boolean;
};

export type PanelSide = { moneda: 'usd' | 'cop'; arriba: number; puesto: number; ganancia: number; ganancia_pct: number };

export type ParticipantPanel = {
  nombre: string;
  estado: 'nuevo' | 'activo' | 'cerrado';
  aportes: number;
  desde: string;
  ultimo_retiro: string;
  participacion_pct: number;
  cuotas: number;
  lados: PanelSide[];
  periodos: Record<Period, PeriodPointData[]>;
};

export type Aviso = { codigo: string; mensaje: string };

export type ResumenParticipant = {
  nombre: string;
  cuotas: number;
  participacion_pct: number;
  valor_actual: number;
  valor_cop: number;
  ganancia_pct: number;
  ganancia_cop_pct: number;
  ganancia_monto: number;
  serie_ganancia: number[];
  activo: boolean;
};

export type Resumen = {
  trm: number;
  tiene_valuacion: boolean;
  valor_total: number;
  valor_cop: number;
  precio_cuota: number;
  aportado: number;
  ganancia: number;
  ganancia_pct: number;
  ganancia_cop: number;
  ganancia_cop_pct: number;
  series: { aportado: number[]; ganancia: number[]; ganancia_cop: number[]; precio_cuota: number[] };
  participantes: ResumenParticipant[];
  oculto_pct: number;
  pasos: { hay_participantes: boolean; hay_movimientos: boolean };
};

export const EMPTY_RESUMEN: Resumen = {
  trm: 1,
  tiene_valuacion: false,
  valor_total: 0,
  valor_cop: 0,
  precio_cuota: 1,
  aportado: 0,
  ganancia: 0,
  ganancia_pct: 0,
  ganancia_cop: 0,
  ganancia_cop_pct: 0,
  series: { aportado: [], ganancia: [], ganancia_cop: [], precio_cuota: [] },
  participantes: [],
  oculto_pct: 0,
  pasos: { hay_participantes: false, hay_movimientos: false },
};

export const DEFAULT_META: Meta = {
  tipos: [...MOVEMENT_TYPES],
  acciones: [...PARTICIPANT_ACTIONS],
  tolerancia_cuotas: 1e-6,
  auth_max_fails: 10,
  auth_window_s: 300,
  trm_desviacion_aviso: 0.15,
  periodos_movimientos: [
    ['todo', 'Todo el historial'],
    ['30d', 'Últimos 30 días'],
    ['3m', 'Últimos 3 meses'],
    ['6m', 'Últimos 6 meses'],
    ['1a', 'Último año'],
  ],
  periodos_grafica: [['week', 'Semana'], ['month', 'Mes'], ['year', 'Año']],
};

export const S: {
  trm: number | null;
  trmReal: boolean;
  historial: FundSnapshot[];
  movimientos: Movement[];
  participantes: Participant[];
  meta: Meta;
  avisos: Aviso[];
  resumen: Resumen;
} = {
  trm: null,
  trmReal: false,
  historial: [],
  movimientos: [],
  participantes: [],
  meta: { ...DEFAULT_META },
  avisos: [],
  resumen: EMPTY_RESUMEN,
};
