import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { fetchMovementsView, fetchParticipantPanel } from '../../api/backend';
import { typeFilterOptions } from '../../utils/movement-types';
import { S, type MovementsView, type ParticipantPanel, type Period } from '../../state/state';
import { quickTransition, revealWithExit } from '../../theme/motion';
import { participantColorStyle } from '../../utils/participant-color';
import { Icon } from '../common/Icon';
import { Skeleton } from '../common/Skeleton';
import { PageHeading } from '../common/PageHeading';
import { Segmented } from '../common/Segmented';
import { EmptyState, InlineError } from '../common/States';
import { SelectMenu } from '../common/SelectMenu';
import { useDebounced } from '../common/useDebounced';
import { useRemote } from '../common/useRemote';
import { MovementTimeline } from './MovementTimeline';
import { PersonPanel } from './PersonPanel';
import { TimelineSkeleton } from './TimelineSkeleton';


export function Movements({ loading, revision, active }: { loading: boolean; revision: number; active: boolean }) {
  const [selected, setSelected] = useState('');
  const [typeChoice, setTypeChoice] = useState('');
  const [query, setQuery] = useState('');
  const [periodChoice, setPeriodChoice] = useState('');
  const [chartChoice, setChartChoice] = useState<Period | ''>('');
  const searchText = useDebounced(query);
  const { filtro_tipos_todos: allTypes, periodo_movimientos_defecto: defaultPeriod, periodo_grafica_defecto: defaultChartPeriod } = S.meta;
  const type = typeChoice || allTypes.valor;
  const period = periodChoice || defaultPeriod;

  const view = useRemote<MovementsView>(
    signal => fetchMovementsView({ person: selected, type: typeChoice, query: searchText, period: periodChoice }, signal),
    [selected, typeChoice, searchText, periodChoice, revision],
    active,
    JSON.stringify([selected, typeChoice, searchText, periodChoice]),
  );
  const [chips, setChips] = useState<MovementsView['participantes']>([]);
  useEffect(() => {
    if (view.data) setChips(view.data.participantes);
  }, [view.data]);
  const selectedName = chips.some(chip => chip.nombre === selected) ? selected : '';
  useEffect(() => {
    if (selected && view.data && !view.data.participantes.some(chip => chip.nombre === selected)) setSelected('');
  }, [selected, view.data]);
  const panel = useRemote<ParticipantPanel | null>(
    signal => (selectedName ? fetchParticipantPanel(selectedName, signal) : Promise.resolve(null)),
    [selectedName, revision],
    active,
  );
  const groups = view.data?.grupos ?? [];
  const waiting = loading || (view.loading && !view.data);

  return (
    <>
      <PageHeading title="Movimientos" />

      <div className="person-chips" role="group" aria-label="Filtrar por participante">
        {[{ nombre: S.meta.filtro_personas_todos.valor, activo: true }, ...chips].map(({ nombre, activo }) => (
          <button key={nombre || 'all'} type="button" className={`person-chip${selectedName === nombre ? ' active' : ''}${nombre && !activo ? ' inactive' : ''}`} aria-pressed={selectedName === nombre} onClick={() => setSelected(nombre)}>
            {nombre ? <span className="chip-dot" style={participantColorStyle(nombre)} /> : null}
            {nombre || S.meta.filtro_personas_todos.etiqueta}
            {nombre && !activo && <small>{S.meta.etiquetas_participante.inactivo}</small>}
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
            <PersonPanel panel={panel.data} period={chartChoice || defaultChartPeriod} setPeriod={setChartChoice} />
          </motion.div>
        )}
      </AnimatePresence>

      {selectedName && panel.loading && panel.data?.nombre !== selectedName && (
        <div className="card" role="status" aria-busy="true" aria-label="Cargando participante">
          <Skeleton width="100%" height={300} />
        </div>
      )}
      {selectedName && panel.error && <InlineError message={panel.error} onRetry={panel.reload} />}

      <div className="mov-filters">
        <label className="mov-search">
          <Icon name="search" />
          <span className="sr-only">Buscar movimientos</span>
          <input type="search" maxLength={S.meta.nombre_max || undefined} placeholder="Buscar por nombre o monto" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <Segmented
          className="mov-type"
          layoutId="movement-type-filter"
          ariaLabel="Tipo de movimiento"
          value={type}
          onChange={value => setTypeChoice(value === allTypes.valor ? '' : value)}
          options={typeFilterOptions(S.meta.tipos, allTypes)}
        />
        <SelectMenu ariaLabel="Período" value={period} onChange={value => setPeriodChoice(value === defaultPeriod ? '' : value)} options={S.meta.periodos_movimientos.map(({ valor, etiqueta }) => ({ value: valor, label: etiqueta }))} />
      </div>

      {view.error && <InlineError message={view.error} onRetry={view.reload} />}

      <AnimatePresence mode="wait" initial={false}>
        <motion.section key={`${selectedName}-${type}-${period}-${waiting ? 'loading' : 'ready'}`} className="card mov-timeline" aria-label="Movimientos" aria-busy={view.loading} {...revealWithExit(quickTransition)}>
          {waiting ? (
            <TimelineSkeleton />
          ) : view.error && !view.data ? (
            <EmptyState title="No se pudieron cargar los movimientos" />
          ) : !groups.length ? (
            <EmptyState title={view.data?.vacio?.titulo ?? ''} text={view.data?.vacio?.texto} />
          ) : (
            <MovementTimeline groups={groups} />
          )}
        </motion.section>
      </AnimatePresence>
    </>
  );
}
