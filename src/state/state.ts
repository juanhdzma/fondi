export type MovementType = string;
export type ParticipantAction = 'agregar' | 'quitar' | 'ocultar' | 'mostrar';

type FundSnapshot = { valor_total: number };

export type MovementTypeInfo = {
  valor: MovementType;
  etiqueta: string;
  etiqueta_filtro: string;
  requiere_conversion: boolean;
  permite_retiro_total: boolean;
  tono: 'pos' | 'neg';
};

type LabeledOption<T extends string = string> = { valor: T; etiqueta: string };

export type Meta = {
  tipos: MovementTypeInfo[];
  tipo_defecto: MovementType;
  filtro_tipos_todos: { valor: string; etiqueta: string };
  filtro_personas_todos: { valor: string; etiqueta: string };
  etiquetas_participante: { inactivo: string; oculto: string; activo: string };
  auth_aviso: string;
  nombre_max: number;
  idempotencia_reuso_s: number;
  retiro_total: { recibo: string; monto: string; cuotas: string };
  etiqueta_monto: string;
  rango_hero_defecto: string;
  periodos_movimientos: LabeledOption[];
  periodo_movimientos_defecto: string;
  periodos_grafica: Array<LabeledOption<Period> & { en_curso: string }>;
  periodo_grafica_defecto: Period;
  rangos_hero: HeroRangeInfo[];
};

type HeroRangeInfo = { valor: string; nombre: string; corto: string; etiqueta: string; frase: string };

type Freshness = { texto: string; obsoleta: boolean };

export type Fund = { ultima: FundSnapshot | null; fecha_minima: string | null; frescura: Freshness | null };

export type HeroPointData = {
  fecha: string;
  eje: string;
  ganancia_periodo: number;
  cambio_pct: number | null;
};

type Spot = { min: number; max: number; at: number };

export type HeroRange = {
  puntos: HeroPointData[];
  cambio_pct: number | null;
  cambio_cop_pct: number | null;
  cambio_trm_pct: number | null;
  spots: { usd: Spot | null; cop: Spot | null; trm: Spot | null };
};

export type MovementPreview = {
  precio_antes: number;
  cuotas: number;
  precio_despues: number;
  cambio_precio_pct: number;
  participacion_antes_pct: number;
  participacion_despues_pct: number;
  aviso: string | null;
  nota: string | null;
};

export type FundPreview = { precio_cuota: number; cambio_pct: number; aviso: string | null };

export type TrmResponse = { trm: number; fresca: boolean };

export type ParticipantRetiroTotal = { monto: number; valor_total_despues: number };

export type WriteResult = { ok: boolean; message: string };

export type ConversionPreview = { monto_cop: number; trm_aplicada: number; aviso: string | null };

export type Period = 'week' | 'month' | 'year';

export type Participant = {
  nombre: string;
  activo: boolean;
  oculto: boolean;
  elegible: boolean;
  cuotas: number;
  valor_actual: number;
  posicion: number | null;
  retiro_total: ParticipantRetiroTotal | null;
};

export type MovementRow = {
  id: number;
  fecha: string;
  persona: string;
  tipo: MovementType;
  monto_firmado: number;
  etiqueta_tipo: string;
  cuando: string;
  detalle: string;
};

export type MovementGroup = { mes: string; titulo: string; anio: string; conteo: string; items: MovementRow[] };

export type MovementsView = {
  participantes: Array<{ nombre: string; activo: boolean }>;
  grupos: MovementGroup[];
  vacio: { titulo: string; texto: string } | null;
};

export type PeriodPointData = {
  valor: number;
  invertido: number;
  inicio: string;
  etiqueta: string;
  etiqueta_larga: string;
  etiqueta_actual: string;
  span_texto: string;
  periodo: number;
  periodo_cop: number;
  periodo_pct: number | null;
  aporte: number;
  first: boolean;
  gap: boolean;
  actual: boolean;
};

export type PanelSide = {
  moneda: 'usd' | 'cop';
  arriba: number;
  puesto: number;
  ganancia: number;
  ganancia_pct: number;
  titulo: string;
  etiqueta_puesto: string;
  etiqueta_ganancia: string;
};

export type ParticipantPanel = {
  nombre: string;
  estado: 'nuevo' | 'activo' | 'cerrado';
  etiqueta_estado: string;
  resumen: string;
  aviso: { titulo: string; detalle: string } | null;
  participacion_pct: number;
  lados: PanelSide[];
  periodos: Record<Period, PeriodPointData[]>;
};

export type Notice = { codigo: string; mensaje: string };

export type FundStep = FundSummary['pasos'][number];

export type SummaryParticipant = {
  nombre: string;
  participacion_pct: number;
  valor_actual: number;
  valor_cop: number;
  ganancia_pct: number;
  ganancia_cop_pct: number;
  ganancia_monto: number;
  serie_ganancia: number[];
  activo: boolean;
};

export type FundSummary = {
  tiene_valuacion: boolean;
  trm: number;
  trm_origen: 'viva' | 'valuacion' | 'ninguna';
  valor_total: number;
  valor_cop: number;
  precio_cuota: number;
  aportado: number;
  ganancia: number;
  ganancia_pct: number;
  ganancia_cop: number;
  ganancia_cop_pct: number;
  series: { aportado: number[]; ganancia: number[]; ganancia_cop: number[]; precio_cuota: number[] };
  participantes: SummaryParticipant[];
  oculto_pct: number;
  titulo_pasos: string;
  pasos: Array<{ etiqueta: string; hecho: boolean }>;
};

export const EMPTY_FUND: Fund = { ultima: null, fecha_minima: null, frescura: null };

export const EMPTY_HERO_RANGE: HeroRange = {
  puntos: [],
  cambio_pct: null,
  cambio_cop_pct: null,
  cambio_trm_pct: null,
  spots: { usd: null, cop: null, trm: null },
};

export const EMPTY_SUMMARY: FundSummary = {
  tiene_valuacion: false,
  trm: 1,
  trm_origen: 'ninguna',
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
  titulo_pasos: '',
  pasos: [],
};

export const EMPTY_META: Meta = {
  tipos: [],
  tipo_defecto: '',
  filtro_tipos_todos: { valor: '', etiqueta: '' },
  filtro_personas_todos: { valor: '', etiqueta: '' },
  etiquetas_participante: { inactivo: '', oculto: '', activo: '' },
  auth_aviso: '',
  nombre_max: 0,
  idempotencia_reuso_s: 0,
  retiro_total: { recibo: '', monto: '', cuotas: '' },
  etiqueta_monto: '',
  rango_hero_defecto: '',
  periodos_movimientos: [],
  periodo_movimientos_defecto: '',
  periodos_grafica: [],
  periodo_grafica_defecto: 'month',
  rangos_hero: [],
};

export const S: {
  trm: number | null;
  ahora: string;
  fondo: Fund;
  hero: Record<string, HeroRange>;
  participantes: Participant[];
  meta: Meta;
  avisos: Notice[];
  participantesResumen: string;
  resumen: FundSummary;
} = {
  trm: null,
  ahora: '',
  fondo: EMPTY_FUND,
  hero: {},
  participantes: [],
  meta: EMPTY_META,
  avisos: [],
  participantesResumen: '',
  resumen: EMPTY_SUMMARY,
};
