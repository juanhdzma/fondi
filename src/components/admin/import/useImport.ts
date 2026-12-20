import { useRef, useState } from 'react';
import { postImportXlsx } from '../../../api/backend';
import type { AdminActions } from '../shared/useAdminActions';

export function useImport(actions: AdminActions, adminKey: string) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [confirming, setConfirming] = useState(false);

  const request = () => {
    if (!file) {
      inputRef.current?.click();
      return;
    }
    setConfirming(true);
  };

  const choose = (chosen: File | null) => {
    setFile(chosen);
    if (chosen) setConfirming(true);
  };

  const run = async () => {
    const chosen = file;
    setConfirming(false);
    if (!chosen) return;
    await actions.mutate('import', 'Importando...', () => postImportXlsx(chosen, adminKey), () => setFile(null));
  };

  return { inputRef, file, confirming, setConfirming, request, choose, run };
}

export type ImportState = ReturnType<typeof useImport>;
