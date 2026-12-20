import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { S } from '../../state/state.js';
import { shareTolerance } from '../../domain/cuotas.js';
import { calcParticipante, cuotasCirc, gananciaCop, historialGananciaFondo, historialParticipante, latest, netContribution, participantesActivos, participantesTodos, participantesVisiblesActivos, rendimientoPct } from '../../domain/computed.js';
import { staggered, reveal } from '../../theme/motion';
import { compact, COP, fmt0, fmtN, fmtN0, fmtQuotaUsd, fmtSigned, fmtSignedPct } from '../../utils/format.js';
import { fmtDateShort } from '../../utils/dates.js';
import { participantColorStyle } from '../../utils/participant-color';
import { gainPhrase } from '../../utils/gain-phrase';
import { tone } from '../../utils/tone';
import { cssVar, useTheme } from '../../theme/theme';
import { HeroChart } from '../charts/HeroChart';
import { heroChange, heroGain, heroSeries, type HeroPoint } from '../charts/hero-series';
import { RANGE_LABELS, RANGES } from '../charts/ranges';
import { CountUp } from '../common/CountUp';
import { Delta } from './Delta';
import { trmTileAriaLabel, trmTileLabel } from './trm-tile';
import { PageHeading } from '../common/PageHeading';
import { Segmented } from '../common/Segmented';
import { Sparkline } from '../charts/Sparkline';
import { SetupSteps } from '../common/States';
import { SummarySkeleton } from './SummarySkeleton';

type Participant = ReturnType<typeof calcParticipante>;

const HIDDEN_SHARE_MIN_PERCENT = 0.5;

const RANGE_PHRASES: Record<string, string> = {
  '1W': 'En la última semana',
  '2W': 'En las últimas 2 semanas',
  '1M': 'En el último mes',
  '3M': 'En los últimos 3 meses',
  '6M': 'En los últimos 6 meses',
  '1A': 'En el último año',
  todo: 'Desde el inicio',
};

// Dónde cae el valor de hoy entre el mínimo y el máximo del período, en porcentaje del tramo.
export function rangeSpot(series: number[], today: number) {
  if (series.length < 2) return null;
  const min = Math.min(...series, today);
  const max = Math.max(...series, today);
  return { min, max, at: max > min ? (today - min) / (max - min) * 100 : 50 };
}

export function Summary({ loading, trmCached, onGoAdmin }: { loading: boolean; trmCached: boolean; onGoAdmin: () => void }) {
  const theme = useTheme();
  const [range, setRange] = useState('1M');
  const [hover, setHover] = useState<HeroPoint | null>(null);
  const [highlightedParticipant, setHighlightedParticipant] = useState('');
  const current = latest();

  const seriesByRange = useMemo(
    () => Object.fromEntries(RANGES.map(([value]) => [value, heroSeries(value)])) as Record<string, HeroPoint[]>,
    [S.historial, S.movimientos],
  );
  const points = seriesByRange[range];
  const rangeReturns = useMemo(
    () => Object.fromEntries(Object.entries(seriesByRange).map(([value, series]) => [value, heroChange(series[0], series.at(-1))])),
    [seriesByRange],
  );
  const history = useMemo(() => historialGananciaFondo(), [S.historial, S.movimientos]);

  const base = points[0];
  const shownPoint = hover ?? points.at(-1);
  const periodGain = Math.round(heroGain(base, shownPoint));
  const periodPct = heroChange(base, shownPoint);
  const gainTone = tone(periodGain);

  const totalShares = cuotasCirc();
  const participants = participantesTodos()
    .map(name => calcParticipante(name))
    .filter(participant => participant.cuotas > shareTolerance())
    .sort((a, b) => b.cuotas - a.cuotas);
  const activeNames = new Set(participantesVisiblesActivos());
  const share = (participant: Participant) => totalShares > 0 ? Math.max(0, participant.cuotas) / totalShares * 100 : 0;
  const visiblePercentage = participants.reduce((total, participant) => total + share(participant), 0);
  const hiddenPercentage = Math.max(0, 100 - visiblePercentage);

  const contributed = netContribution(S.movimientos);
  const gain = current ? current.valor_total - contributed : 0;
  const { ganancia_pct: gainPercentage, ganancia_cop_pct: gainCopPercentage } = rendimientoPct(S.movimientos);
  const gainCop = current ? gananciaCop(S.movimientos, current.valor_total) : 0;

  const colors = useMemo(() => ({ pos: cssVar('--pos'), neg: cssVar('--neg'), muted: cssVar('--muted') }), [theme]);

  const slices = [
    ...participants.map(participant => ({ key: participant.nombre, weight: share(participant) })),
    ...(hiddenPercentage > HIDDEN_SHARE_MIN_PERCENT ? [{ key: '', weight: hiddenPercentage }] : []),
  ];

  useEffect(() => {
    const clearHighlight = (event: PointerEvent) => {
      if (!(event.target as Element).closest('[data-participant-highlight]')) setHighlightedParticipant('');
    };
    document.addEventListener('pointerdown', clearHighlight);
    return () => document.removeEventListener('pointerdown', clearHighlight);
  }, []);

  const participantInteraction = (name: string) => ({
    'data-participant-highlight': true,
    onPointerEnter: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse') setHighlightedParticipant(name);
    },
    onPointerLeave: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse') setHighlightedParticipant('');
    },
    onFocus: (event: React.FocusEvent<HTMLButtonElement>) => {
      if (event.currentTarget.matches(':focus-visible')) setHighlightedParticipant(name);
    },
    onBlur: () => setHighlightedParticipant(''),
    onPointerUp: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType !== 'mouse') setHighlightedParticipant(currentName => currentName === name ? '' : name);
    },
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
      if (event.detail === 0) setHighlightedParticipant(currentName => currentName === name ? '' : name);
    },
  });
  const dim = (name: string) => highlightedParticipant && highlightedParticipant !== name ? ' dimmed' : '';

  const rangeEnd = points.at(-1);
  const trmSource = { cached: trmCached, real: S.trmReal };
  const pesos = (current?.valor_total ?? 0) * (S.trm || 1);
  const values = [
    { label: 'Valor en dólares', value: current ? <CountUp value={current.valor_total} format={fmt0} /> : '—', change: heroChange(base, rangeEnd), neutral: false, spot: rangeSpot(points.map(point => point.valor), current?.valor_total ?? 0), format: fmt0 },
    { label: 'Valor en pesos', value: current ? <CountUp value={pesos} format={COP} /> : '—', change: heroChange(base, rangeEnd, 'cop'), neutral: false, spot: rangeSpot(points.map(point => point.valor * point.trm), pesos), format: (value: number) => `$ ${compact(value)}` },
    {
      label: trmTileLabel(trmSource),
      value: S.trm ? `$ ${fmtN(S.trm)}` : '—',
      valueAriaLabel: S.trm ? trmTileAriaLabel(trmSource, `$ ${fmtN(S.trm)}`) : undefined,
      estimated: !S.trmReal,
      change: S.trmReal && base?.trm && S.trm && points.length > 1 ? (S.trm - base.trm) / base.trm * 100 : null,
      neutral: true,
      spot: S.trm && S.trmReal ? rangeSpot(points.map(point => point.trm), S.trm) : null,
      format: (value: number) => `$ ${fmtN0(value)}`,
    },
  ];

  const totals = [
    { label: 'Aportado', value: current ? fmt0(contributed) : '—', tone: '', pct: null, series: history.map(row => row.aportado), color: colors.muted },
    { label: 'Ganancia USD', value: current ? fmtSigned(gain, fmt0) : '—', tone: tone(gain), pct: gainPercentage, series: history.map(row => row.ganancia), color: gain >= 0 ? colors.pos : colors.neg },
    { label: 'Ganancia COP', value: current ? fmtSigned(gainCop, COP) : '—', tone: tone(gainCop), pct: gainCopPercentage, series: history.map(row => row.ganancia_cop), color: gainCop >= 0 ? colors.pos : colors.neg },
    { label: 'Valor de la cuota', value: current ? fmtQuotaUsd(current.precio_cuota) : '—', tone: '', pct: null, series: history.map(row => row.precio_cuota), color: colors.muted },
  ];

  if (loading) return <><PageHeading title="Resumen" /><SummarySkeleton /></>;

  if (!current) {
    return (
      <>
        <PageHeading title="Resumen" />
        <SetupSteps
          steps={[
            { label: 'Agregar participantes', done: participantesActivos().length > 0 },
            { label: 'Registrar los primeros aportes', done: S.movimientos.length > 0 },
            { label: 'Registrar el valor del fondo', done: false },
          ]}
          onAction={onGoAdmin}
        />
      </>
    );
  }

  return (
    <>
      <PageHeading title="Resumen" />

      <div className="resumen-grid">
        <div className="resumen-main">
          <section className="value-tiles" aria-label="Valor del fondo">
            {values.map((item, index) => (
              <motion.div key={item.label} className="total-tile" {...reveal(staggered(index))}>
                <span className="total-label">{item.label}</span>
                <b className={`total-value${item.estimated ? ' estimated' : ''}`} role={item.valueAriaLabel ? "img" : undefined} aria-label={item.valueAriaLabel}>{item.value}</b>
                <span className={`tile-change${item.neutral ? ' neutral' : ''}`}>{item.change !== null && <><Delta value={item.change} lead /> en {RANGE_LABELS[range]}</>}</span>
                {item.spot && (
                  <>
                    <div className={`range-track${item.neutral ? ' neutral' : ''}`} role="img" aria-label={`En ${RANGE_LABELS[range]}: mínimo ${item.format(item.spot.min)}, máximo ${item.format(item.spot.max)}`}><i style={{ left: `${item.spot.at}%` }} /></div>
                    <div className="range-ends" aria-hidden="true"><span><em>mín. </em>{item.format(item.spot.min)}</span><span><em>máx. </em>{item.format(item.spot.max)}</span></div>
                  </>
                )}
              </motion.div>
            ))}
          </section>

          <motion.section className="chart-card summary-hero" {...reveal(staggered(1))}>
            {points.length > 0 && (
              <p className="hero-story">
                {hover ? `Al ${fmtDateShort(hover.fecha)}` : RANGE_PHRASES[range]} el fondo{' '}
                {gainTone === 'zero' ? gainPhrase(0, fmt0) : (
                  <>
                    <b className={gainTone}>{gainPhrase(periodGain, fmt0, hover ? 'running' : 'past')}</b>
                    {periodPct !== null && <span className={gainTone}> ({fmtSignedPct(periodPct)})</span>}
                  </>
                )}
              </p>
            )}
            <div className="chart-wrap">
              <HeroChart range={range} points={points} onHover={setHover} />
            </div>
            <Segmented
              variant="pills"
              layoutId="summary-range"
              ariaLabel="Período del gráfico"
              value={range}
              onChange={setRange}
              options={RANGES.map(([value, full, short]) => {
                const pct = rangeReturns[value];
                return {
                  value,
                  label: short,
                  ariaLabel: `${full}${pct === null ? '' : `, rendimiento ${fmtSignedPct(pct)}`}`,
                  extra: pct !== null && <small className={`control-label ${tone(pct)}`}>{fmtSignedPct(pct)}</small>,
                };
              })}
            />
          </motion.section>

          <section className="totals-tiles" aria-label="Totales actuales">
            {totals.map((total, index) => (
              <motion.div key={total.label} className="total-tile" {...reveal(staggered(index + 1))}>
                <span className="total-label">{total.label}</span>
                <b className={`total-value ${total.tone}`}>{total.value}{total.pct !== null && current && <small> ({fmtSignedPct(total.pct)})</small>}</b>
                <Sparkline values={total.series} color={total.color} />
              </motion.div>
            ))}
          </section>
        </div>

        <motion.section className="participants-card" aria-labelledby="participants-title" {...reveal(staggered(2))}>
          <div className="section-head">
            <h2 id="participants-title">Participantes</h2>
          </div>
          {!participants.length ? (
            <div className="empty"><div className="empty-title">Sin participantes visibles</div><div className="empty-text">Puedes volver a mostrarlos desde el panel Admin.</div></div>
          ) : (
            <>
              <div className="share-bar" role="img" aria-label={`Distribución de la participación: ${participants.map(participant => `${participant.nombre} ${share(participant).toFixed(0)}%`).join(', ')}`}>
                {slices.map(slice => (
                  <span
                    key={slice.key || 'hidden'}
                    className={slice.key ? dim(slice.key).trim() : ''}
                    style={{ flexGrow: slice.weight, ...(slice.key ? participantColorStyle(slice.key) : {}) }}
                    data-participant-highlight={slice.key ? true : undefined}
                    onPointerEnter={event => { if (slice.key && event.pointerType === 'mouse') setHighlightedParticipant(slice.key); }}
                    onPointerLeave={event => { if (event.pointerType === 'mouse') setHighlightedParticipant(''); }}
                    onPointerUp={event => { if (slice.key && event.pointerType !== 'mouse') setHighlightedParticipant(currentName => currentName === slice.key ? '' : slice.key); }}
                  />
                ))}
              </div>
              <div className="p-rows">
                {participants.map((participant, index) => (
                  <motion.button
                    type="button"
                    key={participant.nombre}
                    className={`p-row${highlightedParticipant === participant.nombre ? ' highlighted' : ''}${dim(participant.nombre)}`}
                    {...reveal(staggered(index + 3))}
                    aria-label={`Resaltar a ${participant.nombre}, ${share(participant).toFixed(0)}% del fondo, ${fmt0(participant.valor_actual)}, rendimiento ${fmtSignedPct(participant.ganancia_pct)} en USD y ${fmtSignedPct(participant.ganancia_cop_pct)} en COP`}
                    aria-pressed={highlightedParticipant === participant.nombre}
                    {...participantInteraction(participant.nombre)}
                  >
                    <span className="p-share" style={participantColorStyle(participant.nombre)}>{share(participant).toFixed(0)}%</span>
                    <span className="p-name">{participant.nombre}{!activeNames.has(participant.nombre) && <span className="p-hist">histórico</span>}</span>
                    <span className="p-spark"><Sparkline values={historialParticipante(participant.nombre).map(row => row.valor - row.invertido)} color={participant.ganancia_monto >= 0 ? colors.pos : colors.neg} /></span>
                    <span className="p-monto">{fmt0(participant.valor_actual)}</span>
                    <Delta value={participant.ganancia_pct} lead />
                    <span className="p-cop">{COP(participant.valor_cop)}</span>
                    <Delta value={participant.ganancia_cop_pct} />
                  </motion.button>
                ))}
                {hiddenPercentage > HIDDEN_SHARE_MIN_PERCENT && (
                  <div className="p-row p-row-hidden"><span className="p-share">{hiddenPercentage.toFixed(0)}%</span><span className="p-name">Oculto</span></div>
                )}
              </div>
            </>
          )}
        </motion.section>
      </div>
    </>
  );
}
