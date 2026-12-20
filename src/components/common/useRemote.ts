import { useEffect, useState } from 'react';
import { errorMessage } from '../../utils/error-message';

type Remote<T> = { data: T | null; error: string; loading: boolean };

export function useRemote<T>(load: (signal: AbortSignal) => Promise<T>, deps: unknown[]): Remote<T> {
  const [state, setState] = useState<Remote<T>>({ data: null, error: '', loading: true });

  useEffect(() => {
    const controller = new AbortController();
    setState(current => ({ ...current, loading: true }));
    load(controller.signal).then(
      data => setState({ data, error: '', loading: false }),
      error => {
        if (!controller.signal.aborted) setState(current => ({ ...current, error: errorMessage(error), loading: false }));
      },
    );
    return () => controller.abort();
  }, deps);

  return state;
}

export function useDebounced<T>(value: T, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
