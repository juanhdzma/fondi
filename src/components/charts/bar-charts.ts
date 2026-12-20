import { Chart, type ChartDataset, type ChartOptions, type Plugin } from 'chart.js/auto';
import { cssVar, withAlpha } from '../../theme/theme';
import { alignedRanges, fitBarThickness } from './bar-layout';
import { CANVAS_FONT } from './chart-options';
import type { PeriodPoint } from './period-summary';

const MAX_TOTALS_BAR = 44;
const MAX_GAIN_BAR = 26;
const COP_ALPHA = 0.45;

export type Pad = { left: number; right: number };
export const samePad = (a: Pad, b: Pad) => Math.abs(a.left - b.left) < 0.5 && Math.abs(a.right - b.right) < 0.5;

type BarOptions = ChartOptions<'bar'> & { _onArea: (pad: Pad) => void };

function barOptions(onArea: (pad: Pad) => void, thickness: (width: number) => number): BarOptions {
  return {
    animation: false,
    events: [],
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { top: 10, left: 0, right: 0, bottom: 2 } },
    onResize: (chart, size) => { chart.data.datasets.forEach(dataset => { (dataset as ChartDataset<'bar'>).barThickness = thickness(size.width); }); },
    plugins: { legend: { display: false }, tooltip: { enabled: false } },
    scales: {
      x: { display: false },
      y: {
        beginAtZero: true,
        ticks: { display: false, maxTicksLimit: 4 },
        grid: { drawTicks: false, color: context => context.tick?.value === 0 ? withAlpha(cssVar('--muted'), 0.55) : cssVar('--line') },
        border: { display: false },
      },
    },
    _onArea: onArea,
  };
}

// Reporta el chartArea para alinear las filas HTML del eje con el centro de cada categoría.
const areaSync: Plugin<'bar'> = {
  id: 'areaSync',
  afterLayout: chart => (chart.options as BarOptions)._onArea?.({ left: chart.chartArea.left, right: chart.width - chart.chartArea.right }),
};

// Chips sobre el cero en los períodos sin barras: "Inicio" en el primero (su ganancia siempre sería
// 0) y "Sin valor" donde no hubo valuación. Si el chip no entra en el ancho del período, queda "—".
function periodChips(points: PeriodPoint[], withStart: boolean): Plugin<'bar'> {
  return {
    id: 'periodChips',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      const slot = chartArea.width / Math.max(points.length, 1);
      const y = Math.min(chart.scales.y.getPixelForValue(0), chartArea.bottom - 11);
      ctx.save();
      ctx.font = `650 10px ${CANVAS_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      points.forEach((point, index) => {
        const label = point.gap ? 'Sin valor' : withStart && point.first ? 'Inicio' : '';
        if (!label) return;
        const text = ctx.measureText(label).width + 14 <= slot - 4 ? label : '—';
        const width = ctx.measureText(text).width + 14;
        const x = chart.scales.x.getPixelForValue(index);
        ctx.fillStyle = cssVar('--surface-2');
        ctx.strokeStyle = cssVar('--line');
        ctx.beginPath();
        ctx.roundRect(x - width / 2, y - 9, width, 18, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = cssVar('--muted');
        ctx.fillText(text, x, y + 0.5);
      });
      ctx.restore();
    },
  };
}

export function totalsChart(canvas: HTMLCanvasElement, points: PeriodPoint[], onArea: (pad: Pad) => void) {
  const thickness = (width: number) => fitBarThickness(width, points.length, 1, MAX_TOTALS_BAR);
  const initial = thickness(canvas.parentElement?.clientWidth ?? 600);
  const segment = { barThickness: initial, grouped: false, borderSkipped: 'start' as const };
  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: points.map(point => point.ts),
      datasets: [
        { label: 'Aportado', data: points.map(point => point.gap ? null : [0, Math.max(0, Math.min(point.invertido, point.valor))]), backgroundColor: withAlpha(cssVar('--muted'), 0.45), ...segment },
        { label: 'Ganancia', data: points.map(point => !point.gap && point.valor > point.invertido ? [Math.max(0, point.invertido), point.valor] : null), backgroundColor: withAlpha(cssVar('--pos'), 0.7), borderRadius: 4, ...segment },
        { label: 'Pérdida', data: points.map(point => !point.gap && point.valor < point.invertido ? [Math.max(0, point.valor), point.invertido] : null), backgroundColor: withAlpha(cssVar('--neg'), 0.7), borderRadius: 4, ...segment },
      ],
    },
    plugins: [areaSync, periodChips(points, false)],
    options: barOptions(onArea, thickness),
  });
}

export function gainChart(canvas: HTMLCanvasElement, points: PeriodPoint[], onArea: (pad: Pad) => void) {
  const usd = points.map(point => point.first || point.gap ? null : point.periodo);
  const cop = points.map(point => point.first || point.gap ? null : point.periodo_cop);
  const [usdRange, copRange] = alignedRanges([usd.map(Number), cop.map(Number)]);
  const pos = cssVar('--pos');
  const neg = cssVar('--neg');
  const colors = (values: Array<number | null>, alpha: number) => values.map(value => withAlpha((value ?? 0) >= 0 ? pos : neg, alpha));
  const thickness = (width: number) => fitBarThickness(width, points.length, 2, MAX_GAIN_BAR);
  const base = barOptions(onArea, thickness);
  const options: BarOptions = {
    ...base,
    scales: {
      ...base.scales,
      y: { ...base.scales?.y, min: usdRange.min, max: usdRange.max },
      y1: { display: false, min: copRange.min, max: copRange.max },
    },
  };
  // Con barThickness fijo Chart.js junta las barras del grupo sin espacio; el borde transparente
  // deja una separación de 2px sin volver al reparto por categoría que las separaba demasiado.
  const bars = { barThickness: thickness(canvas.parentElement?.clientWidth ?? 600), borderRadius: 4, borderWidth: { left: 1, right: 1 }, borderColor: 'transparent' };
  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: points.map(point => point.ts),
      datasets: [
        { label: 'USD', data: usd, yAxisID: 'y', backgroundColor: colors(usd, 1), ...bars },
        { label: 'COP', data: cop, yAxisID: 'y1', backgroundColor: colors(cop, COP_ALPHA), ...bars },
      ],
    },
    plugins: [areaSync, periodChips(points, true)],
    options,
  });
}
