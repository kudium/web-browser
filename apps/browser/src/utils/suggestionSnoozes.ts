import { useCallback, useEffect, useState } from 'react';

const storageKey = 'kudium-suggestion-snoozes-v1';
const LIMIT = 500;
type Snoozes = Record<string, number>;

/** Opaque IDs and times only; titles never leave their encrypted store. */
export function readSnoozes(now = Date.now()): Snoozes {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved)
        .filter(
          (entry): entry is [string, number] =>
            typeof entry[1] === 'number' && entry[1] > now,
        )
        .slice(-LIMIT),
    );
  } catch {
    return {};
  }
}

/** Hides a suggestion for a while. The item itself is not changed. */
export function useSuggestionSnoozes() {
  const [snoozes, setSnoozes] = useState(readSnoozes);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === storageKey) setSnoozes(readSnoozes());
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  useEffect(() => {
    const next = Math.min(...Object.values(snoozes));
    if (!Number.isFinite(next)) return undefined;
    // One timer for the next return; no polling.
    const timer = window.setTimeout(
      () => setSnoozes(readSnoozes()),
      Math.min(2147483647, Math.max(1, next - Date.now() + 1)),
    );
    return () => clearTimeout(timer);
  }, [snoozes]);
  const snooze = useCallback((id: string, until: number) => {
    const next = { ...readSnoozes(), [id]: until };
    setSnoozes(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* It still applies to this window. */
    }
  }, []);
  return { snoozed: (id: string) => id in snoozes, snooze };
}
