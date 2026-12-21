import { useEffect, useState } from 'react';
import { errorMessage } from '../../utils/error-message';

type Remote<T> = { data: T | null; error: string; loading: boolean };
type RemoteResult<T> = Remote<T> & { reload: () => void };

export function useRemote<T>(load: (signal: AbortSignal) => Promise<T>, deps: unknown[], enabled = true): RemoteResult<T> {
  const [state, setState] = useState<Remote<T>>({ data: null, error: '', loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setState(current => ({ ...current, error: '', loading: true }));
    load(controller.signal).then(
      data => setState({ data, error: '', loading: false }),
      error => {
        if (!controller.signal.aborted) setState(current => ({ ...current, error: errorMessage(error), loading: false }));
      },
    );
    return () => controller.abort();
  }, [...deps, attempt, enabled]);

  return { ...state, reload: () => setAttempt(count => count + 1) };
}

export function useDebounced<T>(value: T, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
