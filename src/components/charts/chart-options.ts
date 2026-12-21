import type { Chart, Plugin, Scale } from 'chart.js/auto';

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

export function crosshairHooks(color: string, onLeave: () => void): Omit<Plugin<'line'>, 'id'> {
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
