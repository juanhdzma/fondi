import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { Chart, type ChartDataset, type ChartOptions, type Plugin } from 'chart.js/auto';
import { fmtDay } from '../../utils/dates';
import { compact, fmt0, fmtSigned } from '../../utils/format';
import { gainPhrase } from '../../utils/gain-phrase';
import { cssVar, useTheme, withAlpha } from '../../theme/theme';
import { CANVAS_FONT, dismissTooltipOutside, crosshairHooks, xAxis } from './chart-options';
import { EmptyState } from '../common/States';
import { zeroStop, type HeroPoint } from './hero-series';
import { rangeInfo, rangeLabel } from './ranges';
import { computeCalendarTicks } from './ticks';

type HeroChartProps = { range: string; points: HeroPoint[]; onHover: (point: HeroPoint | null, byKeyboard?: boolean) => void };

export function HeroChart({ range, points, onHover }: HeroChartProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  const chartRef = useRef<Chart<'line'> | null>(null);
  const cursor = useRef(-1);
  const hoverRef = useRef(onHover);
  useLayoutEffect(() => { hoverRef.current = onHover; });

  useEffect(() => {
    if (!canvas.current || !points.length) return;
    const ticks = computeCalendarTicks(points.map(point => point.ts));
    const muted = cssVar('--muted');
    const line = cssVar('--line');
    const surface = cssVar('--surface');
    const [pos, neg] = [cssVar('--pos'), cssVar('--neg')];
    const gains = points.map(point => point.ganancia_periodo);
    const [low, high] = [Math.min(0, ...gains), Math.max(0, ...gains)];
    const pad = (high - low) * 0.12;
    const split = (chart: Chart, alpha: number) => {
      const { ctx, chartArea, scales } = chart;
      if (!chartArea) return 'transparent';
      const zero = zeroStop(scales.y.getPixelForValue(0), chartArea.top, chartArea.height);
      const fill = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
      fill.addColorStop(0, withAlpha(pos, alpha));
      fill.addColorStop(zero, withAlpha(pos, alpha));
      fill.addColorStop(zero, withAlpha(neg, alpha));
      fill.addColorStop(1, withAlpha(neg, alpha));
      return fill;
    };

    const endDot: Plugin<'line'> = {
      id: 'heroEnd',
      afterDatasetsDraw(chart) {
        const end = chart.getDatasetMeta(0).data.at(-1);
        if (!end) return;
        const { ctx } = chart;
        ctx.save();
        ctx.fillStyle = gains.at(-1)! < 0 ? neg : pos;
        ctx.strokeStyle = surface;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(end.x, end.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      },
    };

    const dataset: ChartDataset<'line'> = {
      data: points.map((point, index) => ({ x: point.ts, y: gains[index] })),
      borderColor: context => split(context.chart, 1),
      backgroundColor: context => split(context.chart, 0.18),
      fill: 'origin',
      borderWidth: 2.5,
      pointRadius: 0,
      pointHoverRadius: 5,
      pointHoverBackgroundColor: context => (context.parsed?.y ?? 0) < 0 ? neg : pos,
      pointHoverBorderColor: surface,
      pointHoverBorderWidth: 3,
      tension: 0,
    };
    const options: ChartOptions<'line'> = {
        animation: false,
        events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { left: 2, right: 8, top: 8, bottom: 4 } },
        interaction: { mode: 'index', intersect: false },
        onHover: (_event, elements) => {
          hoverRef.current(elements.length ? points[elements[0].index] : null);
        },
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: {
            ...xAxis(ticks),
            ticks: { display: true, color: muted, font: { size: 12, family: CANVAS_FONT }, maxRotation: 0, autoSkip: true, autoSkipPadding: 18, callback: value => fmtDay(new Date(Number(value))) },
          },
          y: {
            position: 'left',
            suggestedMin: low < 0 ? low - pad : 0,
            suggestedMax: high > 0 ? high + pad : low < 0 ? 0 : 1,
            ticks: { color: muted, font: { size: 12, family: CANVAS_FONT }, maxTicksLimit: 5, callback: value => value === 0 ? '0' : fmtSigned(Number(value), compact) },
            grid: { color: context => context.tick?.value === 0 ? withAlpha(muted, 0.55) : line },
            border: { display: false },
          },
        },
    };

    const chart = new Chart(canvas.current, {
      type: 'line',
      data: { datasets: [dataset] },
      plugins: [endDot, { id: 'heroCrosshair', ...crosshairHooks(muted, () => hoverRef.current(null)) }],
      options,
    });
    chartRef.current = chart;
    cursor.current = -1;
    const stopOutsideDismiss = dismissTooltipOutside(chart, canvas.current, () => hoverRef.current(null));
    return () => {
      stopOutsideDismiss();
      chart.destroy();
      chartRef.current = null;
    };
  }, [points, theme]);

  if (!points.length) return <EmptyState title="Sin historial" text="El gráfico aparecerá después de la primera valuación." />;

  const showPoint = (index: number) => {
    const chart = chartRef.current;
    if (!chart) return;
    cursor.current = index;
    chart.setActiveElements(index < 0 ? [] : [{ datasetIndex: 0, index }]);
    chart.update('none');
    hoverRef.current(index < 0 ? null : points[index], true);
  };

  const browse = (event: KeyboardEvent) => {
    const last = points.length - 1;
    const target = { ArrowRight: Math.min(last, cursor.current + 1), ArrowLeft: Math.max(0, cursor.current < 0 ? last : cursor.current - 1), Home: 0, End: last }[event.key];
    if (event.key === 'Escape') showPoint(-1);
    if (target === undefined) return;
    event.preventDefault();
    showPoint(target);
  };

  const gain = points.at(-1)!.ganancia_periodo;

  return (
    <>
      <div className="hero-canvas" tabIndex={0} role="group" aria-label="Ganancia del fondo en el período. Usa las flechas para recorrer los puntos y Escape para salir." onKeyDown={browse} onBlur={() => showPoint(-1)}>
        <canvas ref={canvas} role="img" aria-label="Ganancia del fondo en el período" aria-describedby="chart-hero-summary" />
      </div>
      <p className="sr-only" id="chart-hero-summary">
        {rangeInfo(range)?.frase ?? `En ${rangeLabel(range)}`} el fondo {gainPhrase(gain, fmt0)}.
      </p>
    </>
  );
}
