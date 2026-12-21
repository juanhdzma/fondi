import { useEffect, useState } from 'react';
import { errorMessage } from '../../../utils/error-message';
import { useDebounced } from '../../common/useRemote';

const PREVIEW_DELAY_MS = 250;

type Preview<T> = { data: T | null; error: string };

export function usePreview<I extends object, T>(input: I | null, load: (input: I, signal: AbortSignal) => Promise<T>) {
  const key = useDebounced(input ? JSON.stringify(input) : '', PREVIEW_DELAY_MS);
  const [state, setState] = useState<Preview<T>>({ data: null, error: '' });

  useEffect(() => {
    if (!key) {
      setState({ data: null, error: '' });
      return;
    }
    const controller = new AbortController();
    setState(current => (current.data || current.error ? { data: null, error: '' } : current));
    load(JSON.parse(key) as I, controller.signal).then(
      data => setState({ data, error: '' }),
      error => {
        if (!controller.signal.aborted) setState({ data: null, error: errorMessage(error) });
      },
    );
    return () => controller.abort();
  }, [key]);

  return { ...state, set: (data: T) => setState({ data, error: '' }) };
}
