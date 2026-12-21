import { useEffect, useState } from 'react';

export const DEBOUNCE_MS = 250;

export function useDebounced<T>(value: T, delayMs: number = DEBOUNCE_MS) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
