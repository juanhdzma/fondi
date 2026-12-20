import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { EMPTY_HERO_RANGE, S, type ResumenParticipant } from '../../state/state.js';
import { staggered, reveal } from '../../theme/motion';
import { compact, COP, fmt0, fmtN, fmtN0, fmtQuotaUsd, fmtSigned, fmtSignedPct } from '../../utils/format.js';
import { fmtDateShort } from '../../utils/dates.js';
import { participantColorStyle } from '../../utils/participant-color';
import { gainPhrase } from '../../utils/gain-phrase';
import { tone } from '../../utils/tone';
import { cssVar, useTheme } from '../../theme/theme';
import { HeroChart } from '../charts/HeroChart';
import { withTimestamps, type HeroPoint } from '../charts/hero-series';
import { rangeInfo, rangeLabel } from '../charts/ranges';
import { CountUp } from '../common/CountUp';
import { Delta } from './Delta';
import { trmTileAriaLabel, trmTileLabel } from './trm-tile';
import { PageHeading } from '../common/PageHeading';
import { Segmented } from '../common/Segmented';
import { Sparkline } from '../charts/Sparkline';
import { SetupSteps } from '../common/States';
import { SummarySkeleton } from './SummarySkeleton';

export function Summary({ loading, trmCached, onGoAdmin }: { loading: boolean; trmCached: boolean; onGoAdmin: () => void }) {
  const theme = useTheme();
  const [range, setRange] = useState('1M');
  const [hover, setHover] = useState<HeroPoint | null>(null);
  const [highlightedParticipant, setHighlightedParticipant] = useState('');
  const resumen = S.resumen;
  const hasValuation = resumen.tiene_valuacion;

  const hero = S.hero[range] ?? EMPTY_HERO_RANGE;
  const points = useMemo(() => withTimestamps(hero.puntos), [hero]);

  const shownPoint = hover ?? points.at(-1);
  const periodGain = Math.round(shownPoint?.ganancia_periodo ?? 0);
  const periodPct = shownPoint?.cambio_pct ?? null;
  const gainTone = tone(periodGain);

  const participants = resumen.participantes;
  const share = (participant: ResumenParticipant) => participant.participacion_pct;
  const hiddenPercentage = resumen.oculto_pct;

  const colors = useMemo(() => ({ pos: cssVar('--pos'), neg: cssVar('--neg'), muted: cssVar('--muted') }), [theme]);

  const slices = [
    ...participants.map(participant => ({ key: participant.nombre, weight: share(participant) })),
    ...(hiddenPercentage > 0 ? [{ key: '', weight: hiddenPercentage }] : []),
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

  const trmSource = { cached: trmCached, real: S.trmReal };
  const values = [
    { label: 'Valor en dólares', value: hasValuation ? <CountUp value={resumen.valor_total} format={fmt0} /> : '—', change: hero.cambio_pct, neutral: false, spot: hero.spots.usd, format: fmt0 },
    { label: 'Valor en pesos', value: hasValuation ? <CountUp value={resumen.valor_cop} format={COP} /> : '—', change: hero.cambio_cop_pct, neutral: false, spot: hero.spots.cop, format: (value: number) => `$ ${compact(value)}` },
    {
      label: trmTileLabel(trmSource),
      value: S.trm ? `$ ${fmtN(S.trm)}` : '—',
      valueAriaLabel: S.trm ? trmTileAriaLabel(trmSource, `$ ${fmtN(S.trm)}`) : undefined,
      estimated: !S.trmReal,
      change: hero.cambio_trm_pct,
      neutral: true,
      spot: hero.spots.trm,
      format: (value: number) => `$ ${fmtN0(value)}`,
    },
  ];

  const { series } = resumen;
  const totals = [
    { label: 'Aportado', value: hasValuation ? fmt0(resumen.aportado) : '—', tone: '', pct: null, series: series.aportado, color: colors.muted },
    { label: 'Ganancia USD', value: hasValuation ? fmtSigned(resumen.ganancia, fmt0) : '—', tone: tone(resumen.ganancia), pct: resumen.ganancia_pct, series: series.ganancia, color: resumen.ganancia >= 0 ? colors.pos : colors.neg },
    { label: 'Ganancia COP', value: hasValuation ? fmtSigned(resumen.ganancia_cop, COP) : '—', tone: tone(resumen.ganancia_cop), pct: resumen.ganancia_cop_pct, series: series.ganancia_cop, color: resumen.ganancia_cop >= 0 ? colors.pos : colors.neg },
    { label: 'Valor de la cuota', value: hasValuation ? fmtQuotaUsd(resumen.precio_cuota) : '—', tone: '', pct: null, series: series.precio_cuota, color: colors.muted },
  ];

  if (loading) return <><PageHeading title="Resumen" /><SummarySkeleton /></>;

  if (!hasValuation) {
    return (
      <>
        <PageHeading title="Resumen" />
        <SetupSteps
          steps={[
            { label: 'Agregar participantes', done: resumen.pasos.hay_participantes },
            { label: 'Registrar los primeros aportes', done: resumen.pasos.hay_movimientos },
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
                <span className={`tile-change${item.neutral ? ' neutral' : ''}`}>{item.change !== null && <><Delta value={item.change} lead /> en {rangeLabel(range)}</>}</span>
                {item.spot && (
                  <>
                    <div className={`range-track${item.neutral ? ' neutral' : ''}`} role="img" aria-label={`En ${rangeLabel(range)}: mínimo ${item.format(item.spot.min)}, máximo ${item.format(item.spot.max)}`}><i style={{ left: `${item.spot.at}%` }} /></div>
                    <div className="range-ends" aria-hidden="true"><span><em>mín. </em>{item.format(item.spot.min)}</span><span><em>máx. </em>{item.format(item.spot.max)}</span></div>
                  </>
                )}
              </motion.div>
            ))}
          </section>

          <motion.section className="chart-card summary-hero" {...reveal(staggered(1))}>
            {points.length > 0 && (
              <p className="hero-story">
                {hover ? `Al ${fmtDateShort(hover.fecha)}` : rangeInfo(range)?.frase} el fondo{' '}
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
              options={S.meta.rangos_hero.map(({ valor: value, nombre: full, corto: short }) => {
                const pct = S.hero[value]?.cambio_pct ?? null;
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
                <b className={`total-value ${total.tone}`}>{total.value}{total.pct !== null && hasValuation && <small> ({fmtSignedPct(total.pct)})</small>}</b>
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
                    <span className="p-name">{participant.nombre}{!participant.activo && <span className="p-hist">histórico</span>}</span>
                    <span className="p-spark"><Sparkline values={participant.serie_ganancia} color={participant.ganancia_monto >= 0 ? colors.pos : colors.neg} /></span>
                    <span className="p-monto">{fmt0(participant.valor_actual)}</span>
                    <Delta value={participant.ganancia_pct} lead />
                    <span className="p-cop">{COP(participant.valor_cop)}</span>
                    <Delta value={participant.ganancia_cop_pct} />
                  </motion.button>
                ))}
                {hiddenPercentage > 0 && (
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
