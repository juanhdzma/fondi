import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../../utils/error-message';
import { useDebounced } from '../../common/useDebounced';

type Preview<T> = { data: T | null; error: string };

export function usePreview<I extends object, T>(input: I | null, load: (input: I, signal: AbortSignal) => Promise<T>) {
  const key = useDebounced(input ? JSON.stringify(input) : '');
  const [state, setState] = useState<Preview<T>>({ data: null, error: '' });
  const settled = useRef('');
  const inFlight = useRef<AbortController | null>(null);
  const current = input ? JSON.stringify(input) : '';

  useEffect(() => {
    if (!key) {
      settled.current = '';
      setState({ data: null, error: '' });
      return;
    }
    if (key === settled.current) return;
    settled.current = '';
    const controller = new AbortController();
    inFlight.current = controller;
    setState(current => (current.data || current.error ? { data: null, error: '' } : current));
    load(JSON.parse(key) as I, controller.signal).then(
      data => {
        if (!controller.signal.aborted) setState({ data, error: '' });
      },
      error => {
        if (!controller.signal.aborted) setState({ data: null, error: errorMessage(error) });
      },
    );
    return () => controller.abort();
  }, [key]);

  return {
    ...state,
    set: (data: T) => {
      inFlight.current?.abort();
      settled.current = current;
      setState({ data, error: '' });
    },
  };
}
