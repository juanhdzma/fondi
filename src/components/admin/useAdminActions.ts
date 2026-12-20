import { useState } from 'react';
import { errorMessage } from '../../utils/error-message';
import type { AdminSection, Saved, Status, Tone } from './types';

export function useAdminActions(onRefresh: () => Promise<void>) {
  const [busy, setBusy] = useState<AdminSection | ''>('');
  const [statuses, setStatuses] = useState<Partial<Record<AdminSection, Status>>>({});

  const status = (section: AdminSection, message: string, tone: Tone = '') => {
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
    if (busy) return;
    setBusy(name);
    try {
      await action();
    } finally {
      setBusy('');
    }
  };

  const mutate = (section: AdminSection, pending: string, request: () => Promise<Saved>, onSaved?: () => void) =>
    run(section, async () => {
      if (pending) status(section, pending);
      try {
        const result = await request();
        onSaved?.();
        await saveAndReload(section, result.message);
      } catch (error) {
        status(section, errorMessage(error), 'err');
      }
    });

  return { busy, statuses, status, clearError, run, mutate };
}

export type AdminActions = ReturnType<typeof useAdminActions>;
