import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { IApp } from '../../types';
import { groupKey } from '../groups';

export const TAB_SWITCHER_DELAY = 200;
export const TAB_SWITCHER_LIMIT = 10;
const HISTORY_LIMIT = 50;
function readHistory(key?: string): string[] {
  try {
    const saved = key ? JSON.parse(localStorage.getItem(key) || '[]') : [];
    return Array.isArray(saved) ? saved.filter(id => typeof id === 'string').slice(0, HISTORY_LIMIT) : [];
  } catch { return []; }
}
interface Session {
  tabs: IApp[];
  index: number;
}
export function useTabSwitcher(
  tabs: IApp[],
  selectedId: string | undefined,
  select: (tab: IApp) => void,
  scope: string,
  /** Remember the order across restarts; omit for private windows. */
  storageKey?: string,
) {
  const [shown, setShown] = useState<Session>();
  const session = useRef<Session | undefined>(undefined);
  // Includes tabs of other spaces, so returning to a space keeps its order.
  const [restored] = useState(() => readHistory(storageKey));
  const history = useRef<string[]>(restored);
  const visible = useRef<string[]>([]);
  const recentRevision = useRef(0);
  const recentListeners = useRef(new Set<() => void>());
  const notifyRecent = useCallback(() => {
    recentRevision.current += 1;
    if (storageKey) localStorage.setItem(storageKey, JSON.stringify(history.current.slice(0, HISTORY_LIMIT)));
    recentListeners.current.forEach((listener) => listener());
  }, [storageKey]);
  const subscribeRecentTabs = useCallback((listener: () => void) => {
    recentListeners.current.add(listener);
    return () => {
      recentListeners.current.delete(listener);
    };
  }, []);
  const getRecentRevision = useCallback(() => recentRevision.current, []);
  const lastSelected = useRef<string | undefined>(undefined);
  // A committed tab counts as current before React renders the selection.
  const committed = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ tabs, selectedId, select });
  latest.current = { tabs, selectedId, select };
  useLayoutEffect(() => {
    const available = new Set(tabs.map((tab) => tab.id));
    if (selectedId !== lastSelected.current) {
      lastSelected.current = selectedId;
      committed.current = undefined;
      if (selectedId && available.has(selectedId))
        history.current = [
          selectedId,
          ...history.current.filter((id) => id !== selectedId),
        ];
    }
    const previous = visible.current;
    visible.current = history.current.filter((id) => available.has(id));
    if (
      previous.length !== visible.current.length ||
      previous.some((id, index) => id !== visible.current[index])
    )
      notifyRecent();
  }, [tabs, selectedId, notifyRecent]);
  const finish = useCallback(
    (commit: boolean) => {
      clearTimeout(timer.current);
      const { current } = session;
      session.current = undefined;
      setShown(undefined);
      const tab = current?.tabs[current.index];
      const available =
        tab && latest.current.tabs.find((item) => item.id === tab.id);
      if (commit && available) {
        // Native shortcut messages can arrive before React renders the selection.
        // Keep MRU ordering current so successive quick chords toggle immediately.
        history.current = [
          available.id,
          ...history.current.filter((id) => id !== available.id),
        ];
        committed.current = available.id;
        notifyRecent();
        latest.current.select(available);
      }
    },
    [notifyRecent],
  );
  useEffect(() => {
    finish(false);
    return () => clearTimeout(timer.current);
  }, [scope, finish]);
  // The shortcut switcher, footer and Recent tabs panel share this MRU list. Build the
  // lookup only on request, and stop after the requested number of matches.
  const getRecentTabs = useCallback(
    (limit = 10, include: (tab: IApp) => boolean = () => true) => {
      if (!Number.isFinite(limit) || Math.floor(limit) <= 0) return [];
      const byId = new Map(latest.current.tabs.map((tab) => [tab.id, tab]));
      const recent: IApp[] = [];
      for (const id of history.current) {
        const tab = byId.get(id);
        if (tab && include(tab)) recent.push(tab);
        if (recent.length >= Math.floor(limit)) break;
      }
      return recent;
    },
    [],
  );
  // Recent tabs first. Tabs not opened yet follow, so the shortcut also works
  // straight after a restart or in a new group: this group's, or any if alone.
  const switcherTabs = () => {
    const recent = getRecentTabs(TAB_SWITCHER_LIMIT);
    const known = new Set(recent.map((tab) => tab.id));
    const others = latest.current.tabs.filter((tab) => !known.has(tab.id));
    const here = latest.current.tabs.find((tab) => tab.id === latest.current.selectedId);
    const near = here ? others.filter((tab) => groupKey(tab) === groupKey(here)) : [];
    return [...recent, ...(recent.length + near.length < 2 ? others : near)].slice(0, TAB_SWITCHER_LIMIT);
  };
  const highlight = (id: string) => {
    const { current } = session;
    const index = current?.tabs.findIndex((tab) => tab.id === id) ?? -1;
    if (!current || index < 0 || index === current.index) return;
    current.index = index;
    setShown((previous) => (previous ? { ...current } : undefined));
  };
  const handle = (action: string) => {
    if (action === 'tab-switcher-commit' || action === 'tab-switcher-cancel') {
      finish(action === 'tab-switcher-commit');
      return true;
    }
    if (action !== 'tab-switcher-next' && action !== 'tab-switcher-previous')
      return false;
    const direction = action === 'tab-switcher-next' ? 1 : -1;
    if (!session.current) {
      const recent = switcherTabs();
      const current = recent[0]?.id === (committed.current ?? latest.current.selectedId);
      if (recent.length < (current ? 2 : 1)) return true;
      session.current = {
        tabs: recent,
        // With no eligible page open, the first step lands on the latest one.
        index: current || direction < 0 ? 0 : -1,
      };
      timer.current = setTimeout(() => {
        if (session.current) setShown({ ...session.current });
      }, TAB_SWITCHER_DELAY);
    }
    const { current } = session;
    current.index =
      (current.index + direction + current.tabs.length) % current.tabs.length;
    setShown((previous) => (previous ? { ...current } : undefined));
    return true;
  };
  const remove = (ids: string[], selectPrevious = true) => {
    const removed = new Set(ids);
    const previousLength = history.current.length;
    history.current = history.current.filter((id) => !removed.has(id));
    if (history.current.length !== previousLength) notifyRecent();
    finish(false);
    if (
      selectPrevious &&
      latest.current.selectedId &&
      removed.has(latest.current.selectedId)
    ) {
      const previous = history.current
        .map((id) => latest.current.tabs.find((tab) => tab.id === id))
        .find((tab) => tab && !removed.has(tab.id));
      if (previous) latest.current.select(previous);
    }
  };
  return {
    shown,
    handle,
    highlight,
    finish,
    remove,
    getRecentTabs,
    subscribeRecentTabs,
    getRecentRevision,
  };
}
