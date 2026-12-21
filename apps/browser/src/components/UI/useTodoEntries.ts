import { useEffect, useState } from 'react';
import type { TodoEntry } from '../../browser/todos';
import { localDay } from '../../browser/todos';
const empty: TodoEntry[] = [];
const maxGroups = 8;

export function useTodoEntries(scope?: string, all = false, suggestions = false) {
  const key = all ? 'all' : scope ?? 'browser';
  const [results, setResults] = useState(() => new Map<string, TodoEntry[]>());
  const [shared, setShared] = useState(empty);
  const [refreshing, setRefreshing] = useState<{ key: string; entries: TodoEntry[] }>();
  const entries = results.get(key) ?? (refreshing?.key === key ? refreshing.entries : undefined);
  const [day, setDay] = useState(localDay);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    let active = results.get(key);
    let generation = 0;
    let timer: number;
    const refresh = async (invalidate = true, locked = false) => {
      // Keep the active list during ordinary updates. Never retain a locked
      // group's data or reuse another group's snapshot after a change.
      if (invalidate) {
        setShared(empty);
        setResults(new Map());
        if (locked) active = undefined;
        setRefreshing(active && { key, entries: active });
      }
      const current = ++generation;
      setDay(localDay());
      try {
        const result = await window.electron.passwordManager({
          action: 'todos',
          scope,
          all,
        });
        if (alive && current === generation) {
          const tasks = result as TodoEntry[];
          active = tasks;
          setRefreshing(undefined);
          if (suggestions) setShared(tasks.filter(task => !task.scope));
          setResults(previous => {
            const next = suggestions ? new Map(previous) : new Map<string, TodoEntry[]>();
            next.set(key, tasks);
            if (next.size > maxGroups) next.delete(next.keys().next().value!);
            return next;
          });
          setError('');
        }
      } catch (failure) {
        if (alive && current === generation) {
          active = undefined;
          setRefreshing({ key, entries: empty });
          setResults(new Map());
          setShared(empty);
          setError(
            String(failure instanceof Error ? failure.message : failure),
          );
        }
      }
    };
    const midnight = () => {
      const next = new Date();
      next.setHours(24, 0, 0, 0);
      timer = window.setTimeout(
        () => {
          refresh();
          midnight();
        },
        Math.max(1, next.getTime() - Date.now()),
      );
    };
    setError('');
    setRefreshing(undefined);
    if (!suggestions || !active) refresh(false);
    midnight();
    const changed = () => { void refresh(); };
    const reset = () => { void refresh(true, true); };
    const stop = window.electron.onTodosChanged?.(changed);
    const locked = window.electron.onPasswordManagerLock?.(reset);
    const groups = window.electron.groupLocks?.onState?.(reset);
    window.addEventListener('focus', changed);
    return () => {
      alive = false;
      generation++;
      clearTimeout(timer);
      stop?.();
      locked?.();
      groups?.();
      window.removeEventListener('focus', changed);
    };
  }, [scope, all, key, suggestions]);
  return { entries: entries ?? shared, day, error, pending: entries === undefined };
}
