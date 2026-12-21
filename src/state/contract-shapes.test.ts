import { describe, expect, it } from 'vitest';
import shapesText from '../../backend/tests/fixtures/contract-shapes.json?raw';
import {
  EMPTY_FUND, EMPTY_HERO_RANGE, EMPTY_META, EMPTY_SUMMARY, type ConversionPreview, type FundPreview, type FundSummary, type HeroPointData, type Meta,
  type MovementGroup, type MovementPreview, type MovementRow, type MovementsView, type PanelSide, type Participant, type ParticipantPanel, type PeriodPointData,
  type SummaryParticipant, type MovementTypeInfo, type Fund, type Notice, type ParticipantRetiroTotal, type TrmResponse, type WriteResult,
} from './state';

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

const tipo: MovementTypeInfo = { valor: '', etiqueta: '', etiqueta_filtro: '', requiere_conversion: false, permite_retiro_total: false, tono: 'pos' };
const resumenParticipante: SummaryParticipant = {
  nombre: '', participacion_pct: 0, valor_actual: 0, valor_cop: 0, ganancia_pct: 0, ganancia_cop_pct: 0, ganancia_monto: 0, serie_ganancia: [], activo: true,
};
const heroPoint: HeroPointData = { fecha: '', eje: '', ganancia_periodo: 0, cambio_pct: null };
const participante: Participant = { nombre: '', activo: true, oculto: false, elegible: true, cuotas: 0, valor_actual: 0, posicion: null, retiro_total: null };
const lado: PanelSide = { moneda: 'usd', arriba: 0, puesto: 0, ganancia: 0, ganancia_pct: 0, titulo: '', etiqueta_puesto: '', etiqueta_ganancia: '' };
const panelPunto: PeriodPointData = {
  valor: 0, invertido: 0, inicio: '', etiqueta: '', etiqueta_larga: '', etiqueta_actual: '', span_texto: '', periodo: 0, periodo_cop: 0, periodo_pct: null,
  aporte: 0, first: false, gap: false, actual: false,
};
const panel: ParticipantPanel = {
  nombre: '', estado: 'nuevo', etiqueta_estado: '', resumen: '', aviso: null, participacion_pct: 0, lados: [], periodos: { week: [], month: [], year: [] },
};
const fila: MovementRow = { id: 0, fecha: '', persona: '', tipo: '', monto_firmado: 0, etiqueta_tipo: '', cuando: '', detalle: '' };
const grupo: MovementGroup = { mes: '', titulo: '', anio: '', conteo: '', items: [] };
const vista: MovementsView = { participantes: [], grupos: [], vacio: null };
const previewMovimiento: MovementPreview = {
  precio_antes: 0, cuotas: 0, precio_despues: 0, cambio_precio_pct: 0, participacion_antes_pct: 0, participacion_despues_pct: 0, aviso: null, nota: null,
};
const previewFondo: FundPreview = { precio_cuota: 0, cambio_pct: 0, aviso: null };
const aviso: Notice = { codigo: '', mensaje: '' };
const panelAviso: NonNullable<ParticipantPanel['aviso']> = { titulo: '', detalle: '' };
const retiroTotal: ParticipantRetiroTotal = { monto: 0, valor_total_despues: 0 };
const spots = EMPTY_HERO_RANGE.spots;
const spot: NonNullable<typeof spots.usd> = { min: 0, max: 0, at: 0 };
const trm: TrmResponse = { trm: 0, fresca: true };
const escritura: WriteResult = { ok: true, message: '' };
const previewConversion: ConversionPreview = { monto_cop: 0, trm_aplicada: 0, aviso: null };
const ultima = { valor_total: 0 } satisfies NonNullable<Fund['ultima']>;
const frescura = { texto: '', obsoleta: false } satisfies NonNullable<Fund['frescura']>;
const paso: FundSummary['pasos'][number] = { etiqueta: '', hecho: false };
const rango: Meta['rangos_hero'][number] = { valor: '', nombre: '', corto: '', etiqueta: '', frase: '' };
const periodoGrafica: Meta['periodos_grafica'][number] = { valor: 'week', etiqueta: '', en_curso: '' };
const periodoMovimientos: Meta['periodos_movimientos'][number] = { valor: '', etiqueta: '' };

describe('the typed samples mirror every other shape the frontend reads', () => {
  it.each([
    ['tipo', tipo], ['resumen_participante', resumenParticipante], ['hero_point', heroPoint], ['participante', participante],
    ['panel', panel], ['panel_lado', lado], ['panel_punto', panelPunto], ['vista', vista], ['vista_grupo', grupo], ['vista_fila', fila],
    ['preview_movimiento', previewMovimiento], ['preview_fondo', previewFondo], ['preview_conversion', previewConversion],
    ['fondo_ultima', ultima], ['fondo_frescura', frescura], ['resumen_paso', paso], ['meta_rango_hero', rango],
    ['meta_periodo_grafica', periodoGrafica], ['meta_periodo_movimientos', periodoMovimientos],
    ['meta_retiro_total', EMPTY_META.retiro_total], ['meta_filtro_tipos_todos', EMPTY_META.filtro_tipos_todos],
    ['meta_filtro_personas_todos', EMPTY_META.filtro_personas_todos], ['meta_etiquetas_participante', EMPTY_META.etiquetas_participante],
    ['vista_vacio', { titulo: '', texto: '' } satisfies NonNullable<MovementsView['vacio']>],
    ['vista_chip', { nombre: '', activo: true } satisfies MovementsView['participantes'][number]],
    ['aviso_fondo', aviso], ['panel_aviso', panelAviso], ['retiro_total', retiroTotal], ['hero_spots', spots], ['hero_spot', spot],
    ['trm', trm], ['escritura', escritura],
  ])('%s has the keys of its endpoint', (name, sample) => {
    expect(keys(sample)).toEqual(shapes[name]);
  });
});
