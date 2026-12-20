import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { EMPTY_HERO_RANGE, S } from '../../state/state';
import { staggered, reveal } from '../../theme/motion';
import { compact, COP, fmt0, fmtN, fmtN0, fmtQuotaUsd, fmtSigned, fmtSignedPct } from '../../utils/format';
import { fmtDateShort } from '../../utils/dates';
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
import { ParticipantsCard } from './ParticipantsCard';
import { SetupSteps } from '../common/States';
import { SummarySkeleton } from './SummarySkeleton';

export function Summary({ loading, trmCached, onGoAdmin }: { loading: boolean; trmCached: boolean; onGoAdmin: () => void }) {
  const theme = useTheme();
  const [chosenRange, setRange] = useState('');
  const range = chosenRange || S.meta.rango_hero_defecto;
  const [hover, setHover] = useState<HeroPoint | null>(null);
  const resumen = S.resumen;

  const hero = S.hero[range] ?? EMPTY_HERO_RANGE;
  const points = useMemo(() => withTimestamps(hero.puntos), [hero]);

  const shownPoint = hover ?? points.at(-1);
  const periodGain = Math.round(shownPoint?.ganancia_periodo ?? 0);
  const periodPct = shownPoint?.cambio_pct ?? null;
  const gainTone = tone(periodGain);

  const colors = useMemo(() => ({ pos: cssVar('--pos'), neg: cssVar('--neg'), muted: cssVar('--muted') }), [theme]);

  if (loading) return <><PageHeading title="Resumen" /><SummarySkeleton /></>;

  if (!resumen.tiene_valuacion) {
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

  const trmSource = { cached: trmCached, real: S.trmReal };
  const values = [
    { label: 'Valor en dólares', value: <CountUp value={resumen.valor_total} format={fmt0} />, change: hero.cambio_pct, neutral: false, spot: hero.spots.usd, format: fmt0 },
    { label: 'Valor en pesos', value: <CountUp value={resumen.valor_cop} format={COP} />, change: hero.cambio_cop_pct, neutral: false, spot: hero.spots.cop, format: (value: number) => `$ ${compact(value)}` },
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
    { label: 'Aportado', value: fmt0(resumen.aportado), tone: '', pct: null, series: series.aportado, color: colors.muted },
    { label: 'Ganancia USD', value: fmtSigned(resumen.ganancia, fmt0), tone: tone(resumen.ganancia), pct: resumen.ganancia_pct, series: series.ganancia, color: resumen.ganancia >= 0 ? colors.pos : colors.neg },
    { label: 'Ganancia COP', value: fmtSigned(resumen.ganancia_cop, COP), tone: tone(resumen.ganancia_cop), pct: resumen.ganancia_cop_pct, series: series.ganancia_cop, color: resumen.ganancia_cop >= 0 ? colors.pos : colors.neg },
    { label: 'Valor de la cuota', value: fmtQuotaUsd(resumen.precio_cuota), tone: '', pct: null, series: series.precio_cuota, color: colors.muted },
  ];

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
              <p className="hero-story" aria-live="polite">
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
                <b className={`total-value ${total.tone}`}>{total.value}{total.pct !== null && <small> ({fmtSignedPct(total.pct)})</small>}</b>
                <Sparkline values={total.series} color={total.color} />
              </motion.div>
            ))}
          </section>
        </div>

        <ParticipantsCard participants={resumen.participantes} hiddenPercentage={resumen.oculto_pct} colors={colors} />
      </div>
    </>
  );
}
