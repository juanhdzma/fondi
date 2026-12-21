import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../utils/error-message';

type Remote<T> = { data: T | null; error: string; loading: boolean };
type RemoteResult<T> = Remote<T> & { reload: () => void };

// `scope` names what the data is about: when it changes the old data is dropped, so a failed request never
// leaves the answer for another filter under the new one. Refetching the same scope keeps the old data.
export function useRemote<T>(load: (signal: AbortSignal) => Promise<T>, deps: unknown[], enabled = true, scope = ''): RemoteResult<T> {
  const [state, setState] = useState<Remote<T>>({ data: null, error: '', loading: true });
  const [attempt, setAttempt] = useState(0);
  const loadedScope = useRef(scope);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const sameScope = loadedScope.current === scope;
    loadedScope.current = scope;
    setState(current => ({ data: sameScope ? current.data : null, error: '', loading: true }));
    load(controller.signal).then(
      data => {
        if (!controller.signal.aborted) setState({ data, error: '', loading: false });
      },
      error => {
        if (!controller.signal.aborted) setState(current => ({ ...current, error: errorMessage(error), loading: false }));
      },
    );
    return () => controller.abort();
  }, [...deps, attempt, enabled]);

  return { ...state, reload: () => setAttempt(count => count + 1) };
}
