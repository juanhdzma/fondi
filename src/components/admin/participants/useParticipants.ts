import { useEffect, useState } from 'react';
import { postParticipante } from '../../../api/backend';
import { S, type Participant, type ParticipantAction } from '../../../state/state';
import { SAVING } from '../shared/types';
import type { AdminActions } from '../shared/useAdminActions';

export function useParticipants(actions: AdminActions, adminKey: string) {
  const { status, clearError, mutate } = actions;
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [removeName, setRemoveName] = useState('');

  useEffect(() => {
    clearError('participants');
  }, [newName]);

  const active: Participant[] = S.participantes.filter(participant => participant.activo);

  const change = (name: string, action: ParticipantAction) => postParticipante({ nombre: name, accion: action }, adminKey);

  const add = async () => {
    const name = newName.trim();
    if (!name) return status('participants', 'Ingresa un nombre', 'err');
    await mutate('participants', SAVING, () => change(name, 'agregar'), () => setNewName(''));
  };

  const toggleVisibility = (participant: Participant) => mutate('participants', '', () => change(participant.nombre, participant.oculto ? 'mostrar' : 'ocultar'));

  const remove = async () => {
    const name = removeName;
    setRemoveName('');
    await mutate('participants', SAVING, () => change(name, 'quitar'));
  };

  return { open, setOpen, newName, setNewName, removeName, setRemoveName, active, add, toggleVisibility, remove };
}

export type ParticipantsState = ReturnType<typeof useParticipants>;
