import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { S, type SummaryParticipant } from '../../state/state';
import { staggered, reveal } from '../../theme/motion';
import { COP, fmt0, fmtShare, fmtSignedPct } from '../../utils/format';
import { participantColorStyle } from '../../utils/participant-color';
import { toneColor } from '../../utils/tone';
import { Sparkline } from '../charts/Sparkline';
import { EmptyState } from '../common/States';
import { Delta } from './Delta';

type Colors = { pos: string; neg: string; muted: string };

export function ParticipantsCard({ participants, hiddenPercentage, colors }: { participants: SummaryParticipant[]; hiddenPercentage: number; colors: Colors }) {
  const [hovered, setHovered] = useState('');
  const [pinned, setPinned] = useState('');
  const highlighted = hovered || pinned;

  useEffect(() => {
    const clearHighlight = (event: PointerEvent) => {
      if (!(event.target as Element).closest('[data-participant-highlight]')) { setHovered(''); setPinned(''); }
    };
    document.addEventListener('pointerdown', clearHighlight);
    return () => document.removeEventListener('pointerdown', clearHighlight);
  }, []);

  const toggle = (name: string) => setPinned(current => current === name ? '' : name);
  const pointerHandlers = (name: string) => ({
    'data-participant-highlight': true,
    onPointerEnter: (event: React.PointerEvent) => { if (event.pointerType === 'mouse') setHovered(name); },
    onPointerLeave: (event: React.PointerEvent) => { if (event.pointerType === 'mouse') setHovered(''); },
    onPointerUp: (event: React.PointerEvent) => { if (event.pointerType !== 'mouse') toggle(name); },
  });
  const dim = (name: string) => highlighted && highlighted !== name ? ' dimmed' : '';

  const slices = [
    ...participants.map(participant => ({ key: participant.nombre, weight: participant.participacion_pct })),
    ...(hiddenPercentage > 0 ? [{ key: '', weight: hiddenPercentage }] : []),
  ];

  return (
    <motion.section className="participants-card" aria-labelledby="participants-title" {...reveal(staggered(2))}>
      <div className="section-head">
        <h2 id="participants-title">Participantes</h2>
      </div>
      {!participants.length ? (
        <EmptyState title="Sin participantes visibles" text="Puedes volver a mostrarlos desde el panel Admin." />
      ) : (
        <>
          <div className="share-bar" role="img" aria-label={`Distribución de la participación: ${participants.map(participant => `${participant.nombre} ${fmtShare(participant.participacion_pct)}`).join(', ')}`}>
            {slices.map(slice => (
              <span
                key={slice.key || 'hidden'}
                className={slice.key ? dim(slice.key).trim() : ''}
                style={{ flexGrow: slice.weight, ...(slice.key ? participantColorStyle(slice.key) : {}) }}
                {...(slice.key ? pointerHandlers(slice.key) : {})}
              />
            ))}
          </div>
          <div className="p-rows">
            {participants.map((participant, index) => {
              const { nombre } = participant;
              return (
                <motion.button
                  type="button"
                  key={nombre}
                  className={`p-row${highlighted === nombre ? ' highlighted' : ''}${dim(nombre)}`}
                  {...reveal(staggered(index + 3))}
                  aria-label={`Resaltar a ${nombre}, ${fmtShare(participant.participacion_pct)} del fondo, ${fmt0(participant.valor_actual)}, rendimiento ${fmtSignedPct(participant.ganancia_pct)} en USD y ${fmtSignedPct(participant.ganancia_cop_pct)} en COP`}
                  aria-pressed={pinned === nombre}
                  {...pointerHandlers(nombre)}
                  onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setHovered(nombre); }}
                  onBlur={() => setHovered('')}
                  onClick={event => { if (event.detail === 0) toggle(nombre); }}
                >
                  <span className="p-share" style={participantColorStyle(nombre)}>{fmtShare(participant.participacion_pct)}</span>
                  <span className="p-name">{nombre}{!participant.activo && <span className="p-hist">{S.meta.etiquetas_participante.inactivo}</span>}</span>
                  <span className="p-spark"><Sparkline values={participant.serie_ganancia} color={toneColor(participant.ganancia_monto, colors)} /></span>
                  <span className="p-monto">{fmt0(participant.valor_actual)}</span>
                  <Delta value={participant.ganancia_pct} lead />
                  <span className="p-cop">{COP(participant.valor_cop)}</span>
                  <Delta value={participant.ganancia_cop_pct} />
                </motion.button>
              );
            })}
            {hiddenPercentage > 0 && (
              <div className="p-row p-row-hidden"><span className="p-share">{fmtShare(hiddenPercentage)}</span><span className="p-name">{S.meta.etiquetas_participante.oculto}</span></div>
            )}
          </div>
        </>
      )}
    </motion.section>
  );
}
