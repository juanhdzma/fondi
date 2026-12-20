import { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { S, type PanelSide, type ParticipantPanel } from '../../state/state.js';
import { quickTransition, springTransition, revealWithExit, reveal } from '../../theme/motion';
import { COP, fmt, fmt0, fmtSigned, fmtSignedPct, signStr } from '../../utils/format.js';
import { fmtDateShort, normDate } from '../../utils/dates.js';
import { tone } from '../../utils/tone';
import { ParticipantBars } from '../charts/ParticipantBars';
import { periodToDateLabel } from '../charts/period-labels';
import { currentPeriodPoint, toPoints, type Period, type PeriodPoint } from '../charts/period-points';
import { useRovingTabs } from '../common/useRovingTabs';
import { ShareRing } from './ShareRing';

const PERIOD_NAMES: Record<Period, string> = { week: 'Semana', month: 'Mes', year: 'Año' };

function PeriodStats({ period, points }: { period: Period; points: PeriodPoint[] }) {
  const point = currentPeriodPoint(points);
  return (
    <section className="period-stats" aria-label="Cifras del período en curso">
      <div className="period-stats-head">
        <b>{point ? periodToDateLabel(point, period) : `${PERIOD_NAMES[period]} en curso`}</b>
      </div>
      {point ? (
        <dl className="period-stats-grid">
          <div><dt>Ganancia USD</dt><dd className={tone(point.periodo)}>{fmtSigned(point.periodo, fmt)}</dd></div>
          <div><dt>Ganancia COP</dt><dd className={tone(point.periodo_cop)}>{fmtSigned(point.periodo_cop, COP)}</dd></div>
          <div><dt>Rendimiento</dt><dd className={point.periodo_pct === null ? 'zero' : tone(point.periodo_pct)}>{point.periodo_pct === null ? '—' : fmtSignedPct(point.periodo_pct)}</dd></div>
        </dl>
      ) : (
        <p className="period-stats-empty">Todavía no hay valuaciones en este período.</p>
      )}
    </section>
  );
}

function sideTexts(side: PanelSide, closed: boolean) {
  const money = side.moneda === 'usd' ? fmt0 : COP;
  const where = side.moneda === 'usd' ? 'en dólares' : 'en pesos';
  return {
    key: side.moneda,
    title: `${closed ? 'Retiró' : 'Hoy tiene'}, ${where}`,
    top: money(side.arriba),
    put: money(side.puesto),
    gainText: money(Math.abs(side.ganancia)),
  };
}

const gainLabel = (gain: number, closed: boolean) => closed ? (gain >= 0 ? 'Ganó' : 'Perdió') : gain >= 0 ? 'Va ganando' : 'Va perdiendo';

export function PersonPanel({ panel, period, setPeriod }: { panel: ParticipantPanel; period: Period; setPeriod: (period: Period) => void }) {
  const { nombre: name, estado, aportes, desde, participacion_pct: share } = panel;
  const periods = S.meta.periodos_grafica;
  const summaries = useMemo(
    () => Object.fromEntries(periods.map(([value]) => [value, toPoints(panel.periodos[value])])) as Record<Period, PeriodPoint[]>,
    [panel, periods],
  );
  const since = desde ? `desde ${fmtDateShort(desde)} ${normDate(desde).slice(0, 4)}` : '';
  const periodKeys = useRovingTabs(periods.map(([value]) => value), setPeriod, id => `period-tab-${id}`);
  const closed = estado === 'cerrado';

  return (
    <motion.section className={`card person-panel ${estado}`} {...reveal(springTransition)}>
      {estado !== 'activo' && (
        <p className="person-notice" role="status">
          {estado === 'nuevo'
            ? <><b>Todavía no ha aportado.</b> Sus cifras aparecerán después del primer aporte.</>
            : <><b>Retiró todo su dinero el {fmtDateShort(panel.ultimo_retiro)}.</b> Esto es su historial en el fondo.</>}
        </p>
      )}
      <div className="person-top">
        <div className="person-head">
          <ShareRing name={name} share={share} />
          <div>
            <h2>{name} <span className={`person-status${estado === 'activo' ? ' on' : ''}`}>{estado === 'activo' ? 'Activo' : 'Inactivo'}</span></h2>
            <span>{estado === 'activo' ? `${share.toFixed(0)}% del fondo · ` : ''}{aportes} {aportes === 1 ? 'aporte' : 'aportes'}{since ? ` · ${since}` : ''}</span>
          </div>
        </div>
        {estado !== 'nuevo' && (
          <div className="person-figs">
            {panel.lados.map(side => {
              const text = sideTexts(side, closed);
              return (
                <section key={text.key}>
                  <h3>{text.title}</h3>
                  <b>{text.top}</b>
                  <dl>
                    <div><dt>{closed ? 'Puso en total' : 'Tiene puesto'}</dt><dd>{text.put}</dd></div>
                    <div><dt>{gainLabel(side.ganancia, closed)}</dt><dd className={tone(side.ganancia)}>{signStr(side.ganancia)}{text.gainText} · {fmtSignedPct(side.ganancia_pct)}</dd></div>
                  </dl>
                </section>
              );
            })}
          </div>
        )}
      </div>
      {estado !== 'nuevo' && (
        <div className="person-chart">
          <div className="period-head">
            <div className="chart-title">Resumen por período</div>
            <div className="period-tabs" role="tablist" aria-label="Agrupar por">
              {periods.map(([value, label], index) => {
                const pct = currentPeriodPoint(summaries[value])?.periodo_pct ?? null;
                const active = period === value;
                return (
                  <button
                    key={value}
                    id={`period-tab-${value}`}
                    type="button"
                    role="tab"
                    aria-controls="period-panel"
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    className={`period-tab${active ? ' active' : ''}`}
                    aria-label={`${label}${pct === null ? '' : `, período en curso ${fmtSignedPct(pct)}`}`}
                    onClick={() => setPeriod(value)}
                    onKeyDown={periodKeys(index)}
                  >
                    {label}
                    {pct !== null && <small className={tone(pct)}>{fmtSignedPct(pct)}</small>}
                  </button>
                );
              })}
            </div>
          </div>
          <div id="period-panel" role="tabpanel" aria-labelledby={`period-tab-${period}`} className="period-panel">
            <PeriodStats period={period} points={summaries[period]} />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={`${name}-${period}`} className="person-bars" {...revealWithExit(quickTransition)}>
                <ParticipantBars name={name} period={period} points={summaries[period]} />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      )}
    </motion.section>
  );
}
