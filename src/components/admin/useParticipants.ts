import { useState } from 'react';
import { postParticipante } from '../../api/backend.js';
import { S, type Participant, type ParticipantAction } from '../../state/state.js';
import { localNow } from './now';
import type { AdminActions } from './useAdminActions';

export function useParticipants(actions: AdminActions, adminKey: string) {
  const { status, mutate } = actions;
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [removeName, setRemoveName] = useState('');

  const active: Participant[] = S.participantes.filter(participant => participant.activo);
  const hiddenCount = active.filter(participant => participant.oculto).length;

  const change = (name: string, action: ParticipantAction) =>
    postParticipante({ fecha: localNow().iso, nombre: name, accion: action }, adminKey);

  const add = async () => {
    const name = newName.trim();
    if (!name) return status('participants', 'Ingresa un nombre', 'err');
    await mutate('participants', 'Guardando...', () => change(name, 'agregar'), () => setNewName(''));
  };

  const toggleVisibility = (participant: Participant) => mutate('participants', '', () => change(participant.nombre, participant.oculto ? 'mostrar' : 'ocultar'));

  const remove = async () => {
    const name = removeName;
    setRemoveName('');
    await mutate('participants', 'Guardando...', () => change(name, 'quitar'));
  };

  return { open, setOpen, newName, setNewName, removeName, setRemoveName, active, hiddenCount, add, toggleVisibility, remove };
}

export type ParticipantsState = ReturnType<typeof useParticipants>;
