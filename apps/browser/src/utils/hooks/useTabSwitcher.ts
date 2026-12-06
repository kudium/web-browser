import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { IApp } from '../../types';

export const TAB_SWITCHER_DELAY = 200;
interface Session {
  tabs: IApp[];
  index: number;
}
export function useTabSwitcher(
  tabs: IApp[],
  selectedId: string | undefined,
  select: (tab: IApp) => void,
  scope: string,
) {
  const [shown, setShown] = useState<Session>();
  const session = useRef<Session | undefined>(undefined);
  const history = useRef<string[]>([]);
  const recentRevision = useRef(0);
  const recentListeners = useRef(new Set<() => void>());
  const notifyRecent = useCallback(() => {
    recentRevision.current += 1;
    recentListeners.current.forEach((listener) => listener());
  }, []);
  const subscribeRecentTabs = useCallback((listener: () => void) => {
    recentListeners.current.add(listener);
    return () => {
      recentListeners.current.delete(listener);
    };
  }, []);
  const getRecentRevision = useCallback(() => recentRevision.current, []);
  const lastSelected = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ tabs, selectedId, select });
  latest.current = { tabs, selectedId, select };
  useLayoutEffect(() => {
    const previous = history.current;
    const available = new Set(tabs.map((tab) => tab.id));
    history.current = history.current.filter((id) => available.has(id));
    if (selectedId !== lastSelected.current) {
      lastSelected.current = selectedId;
      if (selectedId && available.has(selectedId))
        history.current = [
          selectedId,
          ...history.current.filter((id) => id !== selectedId),
        ];
    }
    if (
      previous.length !== history.current.length ||
      previous.some((id, index) => id !== history.current[index])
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
  const handle = (action: string) => {
    if (action === 'tab-switcher-commit' || action === 'tab-switcher-cancel') {
      finish(action === 'tab-switcher-commit');
      return true;
    }
    if (action !== 'tab-switcher-next' && action !== 'tab-switcher-previous')
      return false;
    const direction = action === 'tab-switcher-next' ? 1 : -1;
    if (!session.current) {
      const recent = getRecentTabs(latest.current.tabs.length);
      if (recent.length < 2) return true;
      session.current = {
        tabs: recent,
        index: 0,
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
    finish,
    remove,
    getRecentTabs,
    subscribeRecentTabs,
    getRecentRevision,
  };
}
