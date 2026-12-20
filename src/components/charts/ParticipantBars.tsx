import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { COP, compact, fmt } from '../../utils/format.js';
import { useTheme } from '../../theme/theme';
import { gainPhrase } from '../../utils/gain-phrase';
import { tone } from '../../utils/tone';
import { gainChart, samePad, totalsChart, type Pad } from './bar-charts';
import { barLabel, periodLabel, signedMoney } from './period-labels';
import type { Period, PeriodPoint } from './period-summary';

function AxisRow({ points, period, pad, render }: { points: PeriodPoint[]; period: Period; pad: Pad; render: (point: PeriodPoint) => ReactNode }) {
  return (
    <div className="bar-axis" style={{ paddingLeft: pad.left, paddingRight: pad.right }}>
      {points.map(point => (
        <div
          key={point.ts}
          className={`bar-axis-item${point.gap ? ' gap' : ''}`}
        >
          <span className="bar-axis-label">{barLabel(point.ts, period)}</span>
          <span className="bar-axis-values">{render(point)}</span>
        </div>
      ))}
    </div>
  );
}

const NO_PAD: Pad = { left: 0, right: 0 };
const SPAN_UNITS: Record<Period, string> = { week: 'semanas', month: 'meses', year: 'años' };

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

  // En pantallas angostas cada gráfica se desliza (4 períodos a la vista); las dos se mueven juntas
  // para que los períodos sigan alineados.
  const syncScroll = (source: HTMLDivElement) => scrollers.current.forEach(scroller => {
    if (scroller && scroller !== source && scroller.scrollLeft !== source.scrollLeft) scroller.scrollLeft = source.scrollLeft;
  });
  const scroller = (slot: 0 | 1, children: ReactNode) => (
    <div className="bar-scroll" ref={element => { scrollers.current[slot] = element; }} onScroll={event => syncScroll(event.currentTarget)}>
      <div className="bar-scroll-inner" style={{ '--periods': points.length } as CSSProperties}>{children}</div>
    </div>
  );

  if (!points.length) return <div className="empty"><div className="empty-title">Sin historial</div></div>;
  const last = points.at(-1)!;

  return (
    <>
      {scroller(0, <>
        <div className="chart-wrap">
          <canvas ref={totals} role="img" aria-label={`Aportado y valor de ${name} por período`} aria-describedby="chart-persona-summary" />
        </div>
        <AxisRow points={points} period={period} pad={pads[0]} render={point => point.gap ? null : (
          <>
            <b>US$ {compact(point.valor)}</b>
            <small className={`flow ${tone(point.aporte)}`}>{point.aporte ? signedMoney(point.aporte, 'US$') : '·'}</small>
          </>
        )} />
      </>)}
      <div className="bar-legend">
        <span><i className="sw-contrib" />Aportado</span>
        <span><i className="sw-gain" />Ganancia</span>
        <span><i className="sw-loss" />Pérdida</span>
      </div>
      <div className="chart-subtitle">Ganancia del período</div>
      {scroller(1, <>
        <div className="chart-wrap gain-wrap">
          <canvas ref={gains} role="img" aria-label={`Ganancia en dólares y pesos de ${name} por período`} aria-describedby="chart-persona-summary" />
        </div>
        <AxisRow points={points} period={period} pad={pads[1]} render={point => point.first || point.gap ? null : (
          <>
            <b className={tone(point.periodo)}>{signedMoney(point.periodo, 'US$')}</b>
            <small className={`cop ${tone(point.periodo_cop)}`}>{signedMoney(point.periodo_cop, '$')}</small>
            {point.span > 1 && <small className="span">{point.span} {SPAN_UNITS[period]}</small>}
          </>
        )} />
      </>)}
      <div className="bar-legend">
        <span><i className="sw-usd" />USD</span>
        <span><i className="sw-cop" />COP</span>
      </div>
      <p className="sr-only" id="chart-persona-summary" aria-live="polite">
        En {periodLabel(last.ts, period)} {name} tiene {fmt(last.valor)} con {fmt(last.invertido)} aportado; el período {gainPhrase(last.periodo, fmt)}{last.periodo !== 0 && ` y ${COP(Math.abs(last.periodo_cop))}`}.
      </p>
    </>
  );
}
