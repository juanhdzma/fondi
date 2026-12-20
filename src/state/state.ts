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

export type ParticipantEvent = {
  fecha: string;
  nombre: string;
  accion: ParticipantAction;
};

export type Meta = {
  tipos: MovementType[];
  acciones: ParticipantAction[];
  tolerancia_cuotas: number;
  auth_max_fails: number;
  auth_window_s: number;
  trm_desviacion_aviso: number;
};

export type Aviso = { codigo: string; mensaje: string };

export const DEFAULT_META: Meta = {
  tipos: [...MOVEMENT_TYPES],
  acciones: [...PARTICIPANT_ACTIONS],
  tolerancia_cuotas: 1e-6,
  auth_max_fails: 10,
  auth_window_s: 300,
  trm_desviacion_aviso: 0.15,
};

export const S: {
  trm: number | null;
  trmReal: boolean;
  historial: FundSnapshot[];
  movimientos: Movement[];
  participantesLog: ParticipantEvent[];
  meta: Meta;
  avisos: Aviso[];
} = {
  trm: null,
  trmReal: false,
  historial: [],
  movimientos: [],
  participantesLog: [],
  meta: { ...DEFAULT_META },
  avisos: [],
};
