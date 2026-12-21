import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { S } from '../../state/state';
import { quickTransition, revealWithExit } from '../../theme/motion';
import { PageHeading } from '../common/PageHeading';
import { Skeleton } from '../common/Skeleton';
import { AdminLock } from './AdminLock';
import { FundForm } from './fund/FundForm';
import { useFundForm } from './fund/useFundForm';
import { ImportPanel } from './import/ImportPanel';
import { useImport } from './import/useImport';
import { MovementForm } from './movement/MovementForm';
import { useMovementForm } from './movement/useMovementForm';
import { ParticipantsPanel } from './participants/ParticipantsPanel';
import { useParticipants } from './participants/useParticipants';
import { ConfirmDialog } from './shared/ConfirmDialog';
import { TaskButton } from './shared/TaskButton';
import { useAdminActions } from './shared/useAdminActions';

type Props = { loading: boolean; onRefresh: () => Promise<void> };

export function Admin({ loading, onRefresh }: Props) {
  const actions = useAdminActions(onRefresh);
  const [adminKey, setAdminKey] = useState('');
  const [task, setTask] = useState<'fund' | 'movement'>('fund');
  const movement = useMovementForm(actions, adminKey);
  const fund = useFundForm(actions, adminKey);
  const participants = useParticipants(actions, adminKey);
  const importer = useImport(actions, adminKey);
  const { busy, statuses } = actions;

  if (loading) {
    return (
      <>
        <PageHeading title="Administración" />
        <div className="card" role="status" aria-busy="true" aria-label="Cargando administración"><Skeleton width="100%" height={300} /></div>
      </>
    );
  }

  if (!adminKey) return <AdminLock actions={actions} onUnlock={setAdminKey} />;

  return (
    <>
      <PageHeading title="Administración">
        <div className="admin-actions" role="group" aria-label="Tarea administrativa">
          <TaskButton selected={task === 'movement'} onSelect={() => setTask('movement')} icon="plus" label="Movimiento" />
          <TaskButton selected={task === 'fund'} onSelect={() => setTask('fund')} icon="trend" label="Actualizar valor" />
        </div>
      </PageHeading>
      <div className="admin-content">
        <AnimatePresence initial={false}>
          {S.avisos.map(aviso => (
            <motion.div key={aviso.codigo} className="admin-check" role="alert" {...revealWithExit(quickTransition)}>{aviso.mensaje}</motion.div>
          ))}
        </AnimatePresence>

        {task === 'movement'
          ? <MovementForm form={movement} status={statuses.movement} busy={busy === 'movement'} locked={busy !== ''} />
          : <FundForm form={fund} status={statuses.fund} busy={busy === 'fund'} locked={busy !== ''} />}
        <ParticipantsPanel state={participants} status={statuses.participants} busy={busy === 'participants'} locked={busy !== ''} />
        <ImportPanel state={importer} status={statuses.import} busy={busy === 'import'} locked={busy !== ''} />
      </div>

      <ConfirmDialog
        open={Boolean(participants.removeName)}
        onOpenChange={open => { if (!open) participants.setRemoveName(''); }}
        title={`Quitar a ${participants.removeName}`}
        description="La persona deja de estar disponible para nuevos movimientos, pero su historial y sus cuotas se mantienen."
        action="Quitar"
        onConfirm={() => void participants.remove()}
      />
      <ConfirmDialog
        open={importer.confirming}
        onOpenChange={importer.setConfirming}
        title="Reemplazar todos los datos"
        description="La importación reemplaza las tres tablas completas por el contenido del archivo. El backend creará un backup antes de continuar."
        action="Importar archivo"
        onConfirm={() => void importer.run()}
      />
    </>
  );
}
