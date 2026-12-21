import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { COP, compactCop, compactUsd, fmt, signedMoney } from '../../utils/format';
import { EmptyState } from '../common/States';
import { useTheme } from '../../theme/theme';
import { gainPhrase, wholeGain } from '../../utils/gain-phrase';
import { tone } from '../../utils/tone';
import { gainChart, samePad, totalsChart, type Pad } from './bar-charts';
import type { Period } from '../../state/state';
import type { PeriodPoint } from './period-points';

function AxisRow({ points, pad, render }: { points: PeriodPoint[]; pad: Pad; render: (point: PeriodPoint) => ReactNode }) {
  return (
    <div className="bar-axis" style={{ paddingLeft: pad.left, paddingRight: pad.right }}>
      {points.map(point => (
        <div
          key={point.ts}
          className={`bar-axis-item${point.gap ? ' gap' : ''}`}
        >
          <span className="bar-axis-label">{point.etiqueta}</span>
          <span className="bar-axis-values">{render(point)}</span>
        </div>
      ))}
    </div>
  );
}

const NO_PAD: Pad = { left: 0, right: 0 };

export function ParticipantBars({ name, period, points }: { name: string; period: Period; points: PeriodPoint[] }) {
  const totals = useRef<HTMLCanvasElement>(null);
  const gains = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  const [pads, setPads] = useState<[Pad, Pad]>([NO_PAD, NO_PAD]);
  const scrollers = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    if (!totals.current || !gains.current || !points.length) return;
    const area = (slot: 0 | 1) => (pad: Pad) => setPads(current => samePad(current[slot], pad) ? current : (slot ? [current[0], pad] : [pad, current[1]]));
    const charts = [totalsChart(totals.current, points, area(0)), gainChart(gains.current, points, area(1))];
    return () => charts.forEach(chart => chart.destroy());
  }, [name, period, points, theme]);

  useEffect(() => {
    scrollers.current.forEach(scroller => { if (scroller) scroller.scrollLeft = scroller.scrollWidth; });
  }, [points]);

  const syncScroll = (source: HTMLDivElement) => scrollers.current.forEach(scroller => {
    if (scroller && scroller !== source && scroller.scrollLeft !== source.scrollLeft) scroller.scrollLeft = source.scrollLeft;
  });
  const scroller = (slot: 0 | 1, label: string, children: ReactNode) => (
    <div className="bar-scroll" tabIndex={0} role="region" aria-label={`${label}, desplazable`} ref={element => { scrollers.current[slot] = element; }} onScroll={event => syncScroll(event.currentTarget)}>
      <div className="bar-scroll-inner" style={{ '--periods': points.length } as CSSProperties}>{children}</div>
    </div>
  );

  if (!points.length) return <EmptyState title="Sin historial" />;
  const last = points.at(-1)!;

  return (
    <>
      {scroller(0, "Aportado y valor por período", <>
        <div className="chart-wrap">
          <canvas ref={totals} role="img" aria-label={`Aportado y valor de ${name} por período`} aria-describedby="chart-persona-summary" />
        </div>
        <AxisRow points={points} pad={pads[0]} render={point => point.gap ? null : (
          <>
            <b>{compactUsd(point.valor)}</b>
            <small className={`flow ${tone(point.aporte, compactUsd)}`}>{point.aporte ? signedMoney(point.aporte, 'usd') : '·'}</small>
          </>
        )} />
      </>)}
      <div className="bar-legend">
        <span><i className="sw-contrib" />Aportado</span>
        <span><i className="sw-gain" />Ganancia</span>
        <span><i className="sw-loss" />Pérdida</span>
      </div>
      <div className="chart-subtitle">Ganancia del período</div>
      {scroller(1, "Ganancia por período", <>
        <div className="chart-wrap gain-wrap">
          <canvas ref={gains} role="img" aria-label={`Ganancia en dólares y pesos de ${name} por período`} aria-describedby="chart-persona-summary" />
        </div>
        <AxisRow points={points} pad={pads[1]} render={point => point.first || point.gap ? null : (
          <>
            <b className={tone(point.periodo, compactUsd)}>{signedMoney(point.periodo, 'usd')}</b>
            <small className={`cop ${tone(point.periodo_cop, compactCop)}`}>{signedMoney(point.periodo_cop, 'cop')}</small>
            {point.span_texto && <small className="span">{point.span_texto}</small>}
          </>
        )} />
      </>)}
      <div className="bar-legend">
        <span><i className="sw-usd" />USD</span>
        <span><i className="sw-cop" />COP</span>
      </div>
      <p className="sr-only" id="chart-persona-summary" aria-live="polite">
        En {last.etiqueta_larga} {name} tiene {fmt(last.valor)} con {fmt(last.invertido)} aportado; el período {gainPhrase(wholeGain(last.periodo), fmt)} en dólares y {gainPhrase(wholeGain(last.periodo_cop), COP)} en pesos.
      </p>
    </>
  );
}
