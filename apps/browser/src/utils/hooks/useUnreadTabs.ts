import { useCallback, useEffect, useState } from 'react';
import { windowWorkspace } from '../windowWorkspace';

// One key per tab prevents simultaneous writes from separate windows from
// replacing each other's changes. Only opaque IDs and timestamps are stored.
const prefix = 'kudium-unread-tab:';
function persistent() {
  return (
    !windowWorkspace.state()?.private &&
    !new URLSearchParams(location.search).has('private')
  );
}
function load() {
  const marks = new Map<string, number>();
  if (!persistent()) return marks;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const stamp = Number(localStorage.getItem(key));
      if (stamp && Number.isSafeInteger(stamp))
        marks.set(key.slice(prefix.length), stamp);
    }
  } catch {
    /* Keep working in memory when storage is unavailable. */
  }
  return marks;
}

// Negative timestamps are manual reminders. They can be marked even while
// the AI ring is active. Positive timestamps wait for the agent to finish.
export function useUnreadTabs() {
  const [marks, setMarks] = useState(load);
  const update = useCallback((ids: string[], stamp = 0) => {
    if (!ids.length) return;
    if (persistent()) {
      try {
        for (const id of ids) {
          if (stamp) localStorage.setItem(prefix + id, String(stamp));
          else localStorage.removeItem(prefix + id);
        }
      } catch {
        /* Keep this window usable. */
      }
    }
    setMarks((previous) => {
      let next = previous;
      for (const id of ids) {
        if ((previous.get(id) || 0) === stamp) continue;
        if (next === previous) next = new Map(previous);
        if (stamp) next.set(id, stamp);
        else next.delete(id);
      }
      return next;
    });
  }, []);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === null) return setMarks(load());
      if (!event.key.startsWith(prefix)) return;
      const id = event.key.slice(prefix.length);
      const stamp = Number(localStorage.getItem(event.key));
      setMarks((previous) => {
        const next = new Map(previous);
        if (stamp && Number.isSafeInteger(stamp)) next.set(id, stamp);
        else next.delete(id);
        return next;
      });
    };
    if (persistent()) window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  return { marks, update };
}
