import type { Chart, Plugin, Scale } from 'chart.js/auto';
import { formatTimestamp } from './timestamps';

export const CANVAS_FONT = 'Geist Variable, system-ui, sans-serif';

export function xAxis(ticks: number[]) {
  return {
    type: 'linear' as const,
    bounds: 'data' as const,
    min: ticks[0],
    max: ticks.at(-1),
    ticks: { display: false },
    afterBuildTicks: (axis: Scale) => { axis.ticks = ticks.map(value => ({ value })); },
    grid: { display: false },
    border: { display: false },
  };
}

function dismissTooltip(chart: Chart<'line'>) {
  chart.setActiveElements([]);
  chart.tooltip?.setActiveElements([], { x: 0, y: 0 });
  chart.update('none');
}

export function dismissTooltipOutside(chart: Chart<'line'>, canvas: HTMLCanvasElement, onLeave: () => void) {
  const dismiss = (event: PointerEvent) => {
    if (event.target === canvas) return;
    dismissTooltip(chart);
    onLeave();
  };
  document.addEventListener('pointerdown', dismiss);
  return () => document.removeEventListener('pointerdown', dismiss);
}

export function crosshairHooks(color: string, onLeave: () => void, chip?: { background: string; text: string }): Omit<Plugin<'line'>, 'id'> {
  return {
    afterDatasetsDraw(chart) {
      const active = chart.getActiveElements()[0];
      if (!active) return;
      const { ctx, chartArea } = chart;
      const x = active.element.x;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, chartArea.top);
      ctx.lineTo(x, chartArea.bottom);
      ctx.stroke();
      if (chip) {
        const label = formatTimestamp((chart.data.datasets[active.datasetIndex].data[active.index] as { x: number }).x);
        ctx.font = `600 12px ${CANVAS_FONT}`;
        const width = ctx.measureText(label).width + 14;
        const left = Math.min(Math.max(x - width / 2, chartArea.left), chartArea.right - width);
        ctx.setLineDash([]);
        ctx.fillStyle = chip.background;
        ctx.beginPath();
        ctx.roundRect(left, chartArea.bottom - 20, width, 20, 6);
        ctx.fill();
        ctx.fillStyle = chip.text;
        ctx.textBaseline = 'middle';
        ctx.fillText(label, left + 7, chartArea.bottom - 10);
      }
      ctx.restore();
    },
    afterEvent(chart: Chart, args: { event: { type: string } }) {
      if (args.event.type === 'mouseout') {
        chart.setActiveElements([]);
        onLeave();
      }
    },
  };
}
