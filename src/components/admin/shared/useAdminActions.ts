import { useRef, useState } from 'react';
import type { WriteResult } from '../../../state/state';
import { writeErrorMessage } from '../../../utils/error-message';
import type { AdminSection, Status, StatusTone } from './types';

export function useAdminActions(onRefresh: () => Promise<void>) {
  const [busy, setBusy] = useState<AdminSection | ''>('');
  const running = useRef(false);
  const [statuses, setStatuses] = useState<Partial<Record<AdminSection, Status>>>({});

  const status = (section: AdminSection, message: string, tone: StatusTone = '') => {
    setStatuses(current => ({ ...current, [section]: { message, tone } }));
  };

  const clearError = (section: AdminSection) => {
    setStatuses(current => current[section]?.tone === 'err' ? { ...current, [section]: { message: '', tone: '' } } : current);
  };

  const saveAndReload = async (section: AdminSection, message: string) => {
    try {
      await onRefresh();
      status(section, message, 'ok');
    } catch {
      status(section, 'Se guardó, pero no pude recargar los datos; recarga la página', 'err');
    }
  };

  const run = async (name: AdminSection, action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(name);
    try {
      await action();
    } finally {
      running.current = false;
      setBusy('');
    }
  };

  const save = async (section: AdminSection, pending: string, request: () => Promise<WriteResult>, onSaved?: () => void) => {
    if (pending) status(section, pending);
    try {
      const result = await request();
      onSaved?.();
      await saveAndReload(section, result.message);
    } catch (error) {
      status(section, writeErrorMessage(error), 'err');
    }
  };

  const mutate = (section: AdminSection, pending: string, request: () => Promise<WriteResult>, onSaved?: () => void) =>
    run(section, () => save(section, pending, request, onSaved));

  return { busy, statuses, status, clearError, run, save, mutate };
}

export type AdminActions = ReturnType<typeof useAdminActions>;
