import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { fetchMovementsView, fetchParticipantPanel } from '../../api/backend.js';
import { typeFilterOptions } from '../../utils/movement-types';
import { S, type MovementsView, type ParticipantPanel } from '../../state/state.js';
import { quickTransition, revealWithExit } from '../../theme/motion';
import { participantColorStyle } from '../../utils/participant-color';
import { Icon } from '../common/Icon';
import { PageHeading } from '../common/PageHeading';
import { Segmented } from '../common/Segmented';
import { SelectMenu } from '../common/SelectMenu';
import { Skeleton } from '../common/Skeleton';
import { useDebounced, useRemote } from '../common/useRemote';
import type { Period } from '../charts/period-points';
import { MovementTimeline } from './MovementTimeline';
import { PersonPanel } from './PersonPanel';

const SEARCH_DELAY_MS = 250;
const SEARCH_MAX_LENGTH = 80;

function TimelineSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando movimientos">
      {[0, 1, 2, 3].map(index => (
        <div className="skeleton-row" key={index}>
          <Skeleton width={48} height={32} />
          <span className="skeleton-stack"><Skeleton width="35%" height={12} /><Skeleton width="25%" height={10} /></span>
          <Skeleton width={90} height={16} />
        </div>
      ))}
    </div>
  );
}

export function Movements({ loading, revision }: { loading: boolean; revision: number }) {
  const [selected, setSelected] = useState('');
  const [type, setType] = useState('all');
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState('todo');
  const [chartPeriod, setChartPeriod] = useState<Period>('month');
  const searchText = useDebounced(query, SEARCH_DELAY_MS);

  const view = useRemote<MovementsView>(
    signal => fetchMovementsView({ person: selected, type, query: searchText, period }, signal),
    [selected, type, searchText, period, revision],
  );
  const chips = view.data?.participantes ?? [];
  const selectedName = chips.some(chip => chip.nombre === selected) ? selected : '';
  const panel = useRemote<ParticipantPanel | null>(
    signal => (selectedName ? fetchParticipantPanel(selectedName, signal) : Promise.resolve(null)),
    [selectedName, revision],
  );
  const groups = view.data?.grupos ?? [];
  const filtered = Boolean(query || type !== 'all' || period !== 'todo');
  const waiting = loading || (view.loading && !view.data);

  return (
    <>
      <PageHeading title="Movimientos" />

      <div className="person-chips" role="group" aria-label="Filtrar por participante">
        {[{ nombre: '', activo: true }, ...chips].map(({ nombre, activo }) => (
          <button key={nombre || 'all'} type="button" className={`person-chip${selectedName === nombre ? ' active' : ''}${nombre && !activo ? ' inactive' : ''}`} aria-pressed={selectedName === nombre} onClick={() => setSelected(nombre)}>
            {nombre ? <span className="chip-dot" style={participantColorStyle(nombre)} /> : null}
            {nombre || 'Todos'}
            {nombre && !activo && <small>inactivo</small>}
          </button>
        ))}
      </div>

      <AnimatePresence initial={false}>
        {selectedName && panel.data?.nombre === selectedName && (
          <motion.div
            key="person-panel"
            initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
            animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
            exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
            transition={quickTransition}
          >
            <PersonPanel panel={panel.data} period={chartPeriod} setPeriod={setChartPeriod} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mov-filters">
        <label className="mov-search">
          <Icon name="search" />
          <span className="sr-only">Buscar movimientos</span>
          <input type="search" maxLength={SEARCH_MAX_LENGTH} placeholder="Buscar por nombre o monto" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <Segmented
          className="mov-type"
          layoutId="movement-type-filter"
          ariaLabel="Tipo de movimiento"
          value={type}
          onChange={setType}
          options={typeFilterOptions(S.meta.tipos)}
        />
        <SelectMenu ariaLabel="Período" value={period} onChange={setPeriod} options={S.meta.periodos_movimientos.map(([value, label]) => ({ value, label }))} />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.section key={`${selectedName}-${type}-${period}-${waiting ? 'loading' : 'ready'}`} className="card mov-timeline" aria-label="Movimientos" {...revealWithExit(quickTransition)}>
          {waiting ? (
            <TimelineSkeleton />
          ) : view.error && !view.data ? (
            <div className="empty"><div className="empty-title">No se pudieron cargar los movimientos</div><p className="empty-text">{view.error}</p></div>
          ) : !groups.length ? (
            <div className="empty"><div className="empty-title">Sin movimientos</div><p className="empty-text">{filtered ? 'Ningún movimiento coincide con los filtros.' : 'Los aportes y retiros aparecerán aquí.'}</p></div>
          ) : (
            <MovementTimeline groups={groups} />
          )}
        </motion.section>
      </AnimatePresence>
    </>
  );
}
