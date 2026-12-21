import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../../utils/error-message';
import { useDebounced } from '../../common/useDebounced';

type Preview<T> = { data: T | null; error: string; key: string };

export function usePreview<I extends object, T>(input: I | null, load: (input: I, signal: AbortSignal) => Promise<T>) {
  const key = useDebounced(input ? JSON.stringify(input) : '');
  const [state, setState] = useState<Preview<T>>({ data: null, error: '', key: '' });
  const settled = useRef('');
  const inFlight = useRef<AbortController | null>(null);
  const current = input ? JSON.stringify(input) : '';

  useEffect(() => {
    if (!key) {
      settled.current = '';
      setState({ data: null, error: '', key: '' });
      return;
    }
    if (key === settled.current) return;
    settled.current = '';
    const controller = new AbortController();
    inFlight.current = controller;
    setState(current => (current.data || current.error ? { data: null, error: '', key } : current));
    load(JSON.parse(key) as I, controller.signal).then(
      data => {
        if (!controller.signal.aborted) setState({ data, error: '', key });
      },
      error => {
        if (!controller.signal.aborted) setState({ data: null, error: errorMessage(error), key });
      },
    );
    return () => controller.abort();
  }, [key]);

  // An answer belongs to the input it was asked for: until the debounce catches up with what is typed now,
  // the receipt of the previous input must not be shown (or saved against).
  const fresh = state.key === current;
  return {
    data: fresh ? state.data : null,
    error: fresh ? state.error : '',
    set: (data: T) => {
      inFlight.current?.abort();
      settled.current = current;
      setState({ data, error: '', key: current });
    },
  };
}
