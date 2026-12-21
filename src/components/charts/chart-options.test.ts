// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { crosshairHooks, dismissTooltipOutside, xAxis } from './chart-options';

const fakeChart = () => ({ setActiveElements: vi.fn(), tooltip: { setActiveElements: vi.fn() }, update: vi.fn() }) as any;

describe('dismissTooltipOutside', () => {
  it('clears the tooltip and tells the owner when a pointer lands outside the canvas', () => {
    const chart = fakeChart();
    const canvas = document.createElement('canvas');
    const onLeave = vi.fn();
    const stop = dismissTooltipOutside(chart, canvas, onLeave);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(chart.setActiveElements).toHaveBeenCalledWith([]);
    expect(onLeave).toHaveBeenCalledTimes(1);
    stop();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('leaves the tooltip alone when the pointer lands on the canvas itself', () => {
    const chart = fakeChart();
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    const onLeave = vi.fn();
    dismissTooltipOutside(chart, canvas, onLeave);
    canvas.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onLeave).not.toHaveBeenCalled();
    expect(chart.update).not.toHaveBeenCalled();
  });
});

describe('crosshairHooks', () => {
  it('notifies the owner when the mouse leaves the chart', () => {
    const onLeave = vi.fn();
    const chart = fakeChart();
    crosshairHooks('#888', onLeave).afterEvent!(chart, { event: { type: 'mouseout' } } as any, {});
    expect(onLeave).toHaveBeenCalled();
    crosshairHooks('#888', onLeave).afterEvent!(chart, { event: { type: 'mousemove' } } as any, {});
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});

describe('xAxis', () => {
  it('pins the axis to the first and last tick so no phantom gap appears', () => {
    expect(xAxis([10, 20, 30])).toMatchObject({ type: 'linear', bounds: 'data', min: 10, max: 30 });
  });
});
