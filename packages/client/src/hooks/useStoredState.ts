import { useState } from 'preact/hooks';

/**
 * State remembered on this device (localStorage), e.g. a preference or the player's name.
 * `parse` turns the stored text back into a value, or null when it isn't usable. In private mode
 * (no storage) the value still works, just for this visit.
 */
export function useStoredState<T>(key: string, fallback: T, parse: (raw: string) => T | null): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw === null ? null : parse(raw);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  });
  const set = (next: T) => {
    setValue(next);
    try {
      localStorage.setItem(key, String(next));
    } catch {
      /* private mode: keep it for this visit only */
    }
  };
  return [value, set];
}
