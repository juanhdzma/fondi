import { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { S, type PanelSide, type ParticipantPanel, type Period } from '../../state/state';
import { quickTransition, springTransition, revealWithExit, reveal } from '../../theme/motion';
import { COP, fmt, fmt0, fmtPct, fmtSigned, fmtSignedPct } from '../../utils/format';
import { tone } from '../../utils/tone';
import { ParticipantBars } from '../charts/ParticipantBars';
import { currentPeriodPoint, toPoints, type PeriodPoint } from '../charts/period-points';
import { useRovingTabs } from '../common/useRovingTabs';
import { ShareRing } from './ShareRing';

function PeriodStats({ period, points }: { period: Period; points: PeriodPoint[] }) {
  const point = currentPeriodPoint(points);
  const inProgress = S.meta.periodos_grafica.find(info => info.valor === period)?.en_curso ?? '';
  return (
    <section className="period-stats" aria-label="Cifras del período en curso">
      <div className="period-stats-head">
        <b>{point ? point.etiqueta_actual : inProgress}</b>
      </div>
      {point ? (
        <dl className="period-stats-grid">
          <div><dt>Ganancia USD</dt><dd className={tone(point.periodo, fmt)}>{fmtSigned(point.periodo, fmt)}</dd></div>
          <div><dt>Ganancia COP</dt><dd className={tone(point.periodo_cop, COP)}>{fmtSigned(point.periodo_cop, COP)}</dd></div>
          <div><dt>Rendimiento</dt><dd className={point.periodo_pct === null ? 'zero' : tone(point.periodo_pct, fmtPct)}>{point.periodo_pct === null ? '—' : fmtSignedPct(point.periodo_pct)}</dd></div>
        </dl>
      ) : (
        <p className="period-stats-empty">Todavía no hay valuaciones en este período.</p>
      )}
    </section>
  );
}

function Side({ side }: { side: PanelSide }) {
  const money = side.moneda === 'usd' ? fmt0 : COP;
  return (
    <section>
      <h3>{side.titulo}</h3>
      <b>{money(side.arriba)}</b>
      <dl>
        <div><dt>{side.etiqueta_puesto}</dt><dd>{money(side.puesto)}</dd></div>
        <div><dt>{side.etiqueta_ganancia}</dt><dd className={tone(side.ganancia, money)}>{fmtSigned(side.ganancia, money)} · {fmtSignedPct(side.ganancia_pct)}</dd></div>
      </dl>
    </section>
  );
}

export function PersonPanel({ panel, period, setPeriod }: { panel: ParticipantPanel; period: Period; setPeriod: (period: Period) => void }) {
  const { nombre: name, estado, participacion_pct: share, aviso } = panel;
  const periods = S.meta.periodos_grafica;
  const summaries = useMemo(
    () => Object.fromEntries(periods.map(({ valor }) => [valor, toPoints(panel.periodos[valor])])) as Record<Period, PeriodPoint[]>,
    [panel, periods],
  );
  const { tabProps } = useRovingTabs(periods.map(({ valor }) => valor), setPeriod, id => `period-tab-${id}`);

  return (
    <motion.section className={`card person-panel ${estado}`} {...reveal(springTransition)}>
      {aviso && <p className="person-notice" role="status"><b>{aviso.titulo}</b> {aviso.detalle}</p>}
      <div className="person-top">
        <div className="person-head">
          <ShareRing name={name} share={share} />
          <div>
            <h2>{name} <span className={`person-status${estado === 'activo' ? ' on' : ''}`}>{panel.etiqueta_estado}</span></h2>
            <span>{panel.resumen}</span>
          </div>
        </div>
        {estado !== 'nuevo' && <div className="person-figs">{panel.lados.map(side => <Side key={side.moneda} side={side} />)}</div>}
      </div>
      {estado !== 'nuevo' && (
        <div className="person-chart">
          <div className="period-head">
            <div className="chart-title">Resumen por período</div>
            <div className="period-tabs" role="tablist" aria-label="Agrupar por">
              {periods.map(({ valor: value, etiqueta: label }, index) => {
                const pct = currentPeriodPoint(summaries[value])?.periodo_pct ?? null;
                const active = period === value;
                return (
                  <button
                    key={value}
                    type="button"
                    className={`period-tab${active ? ' active' : ''}`}
                    aria-label={`${label}${pct === null ? '' : `, período en curso ${fmtSignedPct(pct)}`}`}
                    {...tabProps(value, index, active, 'period-panel')}
                    onClick={() => setPeriod(value)}
                  >
                    {label}
                    {pct !== null && <small className={tone(pct, fmtPct)}>{fmtSignedPct(pct)}</small>}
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
