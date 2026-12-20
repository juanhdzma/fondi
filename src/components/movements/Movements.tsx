import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { typeFilterOptions } from '../../utils/movement-types';
import { S, type Movement } from '../../state/state.js';
import { calcParticipante, cuotasCirc, estadoParticipante, historialParticipante, participantesTodos, participantesVisiblesActivos, porcentajeRetiro } from '../../domain/computed.js';
import { quickTransition, springTransition, staggered, revealWithExit, reveal } from '../../theme/motion';
import { COP, fmt, fmt0, fmtN0, fmtPct, fmtSigned, fmtSignedPct, signStr } from '../../utils/format.js';
import { fmtDateShort, monthYearParts, normDate } from '../../utils/dates.js';
import { filterMovements, groupByMonth, PERIODS, withOccurrenceKeys } from '../../utils/movements.js';
import { ParticipantBars } from '../charts/ParticipantBars';
import { periodToDateLabel } from '../charts/period-labels';
import { CHART_PERIODS, currentPeriodPoint, periodSummary, type Period, type PeriodPoint } from '../charts/period-summary';
import { participantColorStyle } from '../../utils/participant-color';
import { tone } from '../../utils/tone';
import { Icon } from '../common/Icon';
import { PageHeading } from '../common/PageHeading';
import { Segmented } from '../common/Segmented';
import { SelectMenu } from '../common/SelectMenu';
import { Skeleton } from '../common/Skeleton';
import { useRovingTabs } from '../common/useRovingTabs';


function ShareRing({ name, share }: { name: string; share: number }) {
  const circumference = 2 * Math.PI * 25;
  return (
    <span className="person-ring" style={participantColorStyle(name)}>
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <circle cx="28" cy="28" r="25" className="person-ring-track" />
        {share > 0 && <circle cx="28" cy="28" r="25" className="person-ring-arc" strokeDasharray={`${circumference * Math.min(share, 100) / 100} ${circumference}`} transform="rotate(-90 28 28)" />}
      </svg>
      <span className="p-avatar">{name.charAt(0).toUpperCase()}</span>
    </span>
  );
}

const PERIOD_IDS = CHART_PERIODS.map(([value]) => value);

const PERIOD_NAMES: Record<Period, string> = { week: 'Semana', month: 'Mes', year: 'Año' };

function PeriodStats({ period, points }: { period: Period; points: PeriodPoint[] }) {
  const point = currentPeriodPoint(points, period);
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

function PersonPanel({ name, period, setPeriod }: { name: string; period: Period; setPeriod: (period: Period) => void }) {
  const participant = calcParticipante(name);
  const total = cuotasCirc();
  const share = total > 0 ? Math.max(0, participant.cuotas) / total * 100 : 0;
  const { estado, aportes, desde, ultimoRetiro } = estadoParticipante(name);
  const summaries = useMemo(() => {
    const rows = historialParticipante(name);
    return Object.fromEntries(CHART_PERIODS.map(([value]) => [value, periodSummary(rows, value)])) as Record<Period, PeriodPoint[]>;
  }, [name, S.historial, S.movimientos]);
  const since = desde ? `desde ${fmtDateShort(desde)} ${normDate(desde).slice(0, 4)}` : '';
  const periodKeys = useRovingTabs(PERIOD_IDS, setPeriod, id => `period-tab-${id}`);
  const closed = estado === 'cerrado';
  const sides = [
    {
      title: closed ? 'Retiró, en dólares' : 'Hoy tiene, en dólares',
      top: fmt0(closed ? participant.retiros_monto : participant.valor_actual),
      put: fmt0(closed ? participant.aportes_monto : participant.aportes_monto - participant.retiros_monto),
      gain: participant.ganancia_monto,
      gainText: fmt0(Math.abs(participant.ganancia_monto)),
      pct: participant.ganancia_pct,
    },
    ...(participant.has_cop ? [{
      title: closed ? 'Retiró, en pesos' : 'Hoy tiene, en pesos',
      top: COP(closed ? participant.cop_invertido + participant.ganancia_cop : participant.valor_cop),
      put: COP(closed ? participant.cop_invertido : participant.valor_cop - participant.ganancia_cop),
      gain: participant.ganancia_cop,
      gainText: COP(Math.abs(participant.ganancia_cop)),
      pct: participant.ganancia_cop_pct,
    }] : []),
  ];
  const gainLabel = (gain: number) => closed ? (gain >= 0 ? 'Ganó' : 'Perdió') : gain >= 0 ? 'Va ganando' : 'Va perdiendo';

  return (
    <motion.section className={`card person-panel ${estado}`} {...reveal(springTransition)}>
      {estado !== 'activo' && (
        <p className="person-notice" role="status">
          {estado === 'nuevo'
            ? <><b>Todavía no ha aportado.</b> Sus cifras aparecerán después del primer aporte.</>
            : <><b>Retiró todo su dinero el {fmtDateShort(ultimoRetiro)}.</b> Esto es su historial en el fondo.</>}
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
            {sides.map(side => (
              <section key={side.title}>
                <h3>{side.title}</h3>
                <b>{side.top}</b>
                <dl>
                  <div><dt>{closed ? 'Puso en total' : 'Tiene puesto'}</dt><dd>{side.put}</dd></div>
                  <div><dt>{gainLabel(side.gain)}</dt><dd className={tone(side.gain)}>{signStr(side.gain)}{side.gainText} · {fmtSignedPct(side.pct)}</dd></div>
                </dl>
              </section>
            ))}
          </div>
        )}
      </div>
      {estado !== 'nuevo' && (
        <div className="person-chart">
          <div className="period-head">
            <div className="chart-title">Resumen por período</div>
            <div className="period-tabs" role="tablist" aria-label="Agrupar por">
              {CHART_PERIODS.map(([value, label], index) => {
                const pct = currentPeriodPoint(summaries[value], value)?.periodo_pct ?? null;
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

export function Movements({ loading }: { loading: boolean }) {
  const names = participantesTodos()
    .map(name => ({ name, cuotas: calcParticipante(name).cuotas }))
    .sort((a, b) => b.cuotas - a.cuotas)
    .map(({ name }) => name);
  const activeNames = new Set(participantesVisiblesActivos());
  const [selected, setSelected] = useState('');
  const [type, setType] = useState('all');
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState('todo');
  const [chartPeriod, setChartPeriod] = useState<Period>('month');
  const selectedName = names.includes(selected) ? selected : '';
  const visible = new Set(names);
  const movements: Movement[] = filterMovements(S.movimientos.filter(movement => visible.has(movement.persona)), { person: selectedName, type, query, period });
  const filtered = Boolean(query || type !== 'all' || period !== 'todo');

  return (
    <>
      <PageHeading title="Movimientos" />

      <div className="person-chips" role="group" aria-label="Filtrar por participante">
        {['', ...names].map(name => (
          <button key={name || 'all'} type="button" className={`person-chip${selectedName === name ? ' active' : ''}${name && !activeNames.has(name) ? ' inactive' : ''}`} aria-pressed={selectedName === name} onClick={() => setSelected(name)}>
            {name ? <span className="chip-dot" style={participantColorStyle(name)} /> : null}
            {name || 'Todos'}
            {name && !activeNames.has(name) && <small>inactivo</small>}
          </button>
        ))}
      </div>

      <AnimatePresence initial={false}>
        {selectedName && (
          <motion.div
            key="person-panel"
            initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
            animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
            exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
            transition={quickTransition}
          >
            <PersonPanel name={selectedName} period={chartPeriod} setPeriod={setChartPeriod} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mov-filters">
        <label className="mov-search">
          <Icon name="search" />
          <span className="sr-only">Buscar movimientos</span>
          <input type="search" placeholder="Buscar por nombre o monto" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <Segmented
          className="mov-type"
          layoutId="movement-type-filter"
          ariaLabel="Tipo de movimiento"
          value={type}
          onChange={setType}
          options={typeFilterOptions(S.meta.tipos)}
        />
        <SelectMenu ariaLabel="Período" value={period} onChange={setPeriod} options={PERIODS.map(([value, label]) => ({ value: String(value), label: String(label) }))} />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.section key={`${selectedName}-${type}-${period}-${loading ? 'loading' : 'ready'}`} className="card mov-timeline" aria-label="Movimientos" {...revealWithExit(quickTransition)}>
          {loading ? (
            <div aria-busy="true" aria-label="Cargando movimientos">
              {[0, 1, 2, 3].map(index => (
                <div className="skeleton-row" key={index}>
                  <Skeleton width={48} height={32} />
                  <span className="skeleton-stack"><Skeleton width="35%" height={12} /><Skeleton width="25%" height={10} /></span>
                  <Skeleton width={90} height={16} />
                </div>
              ))}
            </div>
          ) : !movements.length ? (
            <div className="empty"><div className="empty-title">Sin movimientos</div><p className="empty-text">{filtered ? 'Ningún movimiento coincide con los filtros.' : 'Los aportes y retiros aparecerán aquí.'}</p></div>
          ) : (groupByMonth(movements) as Array<{ key: string; items: Movement[] }>).map((group, groupIndex) => {
            const [month, year] = monthYearParts(group.key);
            return (
              <motion.div className="mov-month-group" key={group.key} {...reveal(staggered(groupIndex))}>
                <div className="mov-month-label">
                  <b>{month}</b>
                  <span>{year}</span>
                  <small>{group.items.length} mov.</small>
                </div>
                <ol className="timeline">
                  {(withOccurrenceKeys(group.items) as Array<{ movement: Movement; key: string }>).map(({ movement, key }) => {
                    const signed = movement.tipo === 'aporte' ? movement.monto : -movement.monto;
                    const time = normDate(movement.fecha).split('T')[1];
                    return (
                      <li key={key} className={`timeline-item ${movement.tipo}`}>
                        <div className="timeline-row">
                          <span className="timeline-who"><b>{movement.persona}</b> <span>· {fmtDateShort(movement.fecha)}{time ? `, ${time.slice(0, 5)}` : ''}</span></span>
                          <b className={`timeline-amount ${tone(signed)}`}><span className="sr-only">{movement.tipo === 'aporte' ? 'Aporte de ' : 'Retiro de '}</span>{signStr(signed)}{fmt(movement.monto)}</b>
                        </div>
                        <div className="timeline-meta">
                          {movement.tipo === 'retiro'
                            ? `Retiró ${fmtPct(porcentajeRetiro(movement))}% de su saldo`
                            : `${movement.monto_cop ? COP(movement.monto_cop) : '—'} · TRM ${movement.trm_dia ? fmtN0(movement.trm_dia) : '—'}`}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </motion.div>
            );
          })}
        </motion.section>
      </AnimatePresence>
    </>
  );
}
