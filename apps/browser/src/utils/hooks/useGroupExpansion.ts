import { useEffect, useMemo, useRef, useState } from 'react';
import type { IApp } from '../../types';
import { AppManager } from '../AppManager';
import { groupKey } from '../groups';
import { lockedGroup } from '../groupAccess';
import { GroupCollapseScheduler } from '../../browser/groupCollapseScheduler';
import type { BrowserPreferences } from '../../browser/preferences';

// Saving can synchronously normalize the workspace and update all tab hosts.
// Keep it out of the visual response, and coalesce a burst of toggles.
export const GROUP_EXPANSION_SAVE_DELAY = 180;

export const groupExpansionKey = (item: IApp) =>
  JSON.stringify([item.spaceId || 'default', groupKey(item)]);
type Expansion = { source: boolean | undefined; favorite: boolean; expanded: boolean };

/** Paint the local toggle first; coalesce saved group chrome updates during idle time. */
export function useGroupExpansion(
  tabs: IApp[],
  onError: (error: unknown) => void,
  automatic?: {
    mode: BrowserPreferences['autoCollapseGroups'];
    minutes: number;
    activeKeys: string[];
  },
) {
  const [overrides, setOverrides] = useState(new Map<string, Expansion>());
  const pending = useRef(new Map<string, Expansion>());
  const automaticCollapse = useRef<GroupCollapseScheduler | undefined>(
    undefined,
  );
  const collapse = useRef<(keys: string[]) => void>(() => {});
  const scheduleAutomatic = useRef<() => void>(() => {});
  const errorHandler = useRef(onError);
  errorHandler.current = onError;
  const groups = useMemo(() => {
    const index = new Map<string, IApp>();
    for (const tab of tabs) {
      if (tab.archived) continue;
      const key = groupExpansionKey(tab);
      if (!index.has(key)) index.set(key, tab);
    }
    return index;
  }, [tabs]);
  useEffect(() => {
    const scheduler = new GroupCollapseScheduler((keys) =>
      collapse.current(keys),
    );
    automaticCollapse.current = scheduler;
    const refresh = () => scheduleAutomatic.current();
    const blur = () => scheduler.releaseInteractions();
    window.addEventListener('focus', refresh);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', refresh);
    // The normal update effect supplies current state; no interval or DOM scan.
    return () => {
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      scheduler.dispose();
      if (automaticCollapse.current === scheduler)
        automaticCollapse.current = undefined;
    };
  }, []);
  const activeKeys = automatic?.activeKeys.join('\0') || '';
  useEffect(() => {
    const active = new Set(automatic?.activeKeys || []);
    const update = () =>
      automaticCollapse.current?.update(
        [...groups.values()].map((item) => {
          const key = groupExpansionKey(item);
          const override = overrides.get(key);
          return {
            key,
            expanded:
              override && override.source === item.sessionChromeCollapsed
                ? override.expanded
                : item.sessionChromeCollapsed === false,
            active: active.has(key) || !!item.favorite || lockedGroup(item),
          };
        }),
        automatic?.mode || 'never',
        automatic?.minutes || 60,
      );
    scheduleAutomatic.current = update;
    update();
  }, [groups, overrides, automatic?.mode, automatic?.minutes, activeKeys]);
  useEffect(() => {
    // External unloads, moves and locks must not be overwritten by a stale toggle.
    setOverrides((previous) => {
      const next = new Map(previous);
      for (const [key, value] of previous) {
        const current = groups.get(key);
        if (
          !current ||
          lockedGroup(current) ||
          current.sessionChromeCollapsed !== value.source
        )
          next.delete(key);
      }
      return next.size === previous.size ? previous : next;
    });
  }, [groups]);
  useEffect(() => {
    if (!pending.current.size) return undefined;
    const flush = () => {
      const changes = new Map(pending.current);
      pending.current.clear();
      try {
        const current = AppManager.getAll();
        const representatives = new Map<string, IApp>();
        for (const tab of current) {
          const key = groupExpansionKey(tab);
          if (!tab.archived && !representatives.has(key))
            representatives.set(key, tab);
        }
        const valid = new Map<string, Expansion>();
        for (const [key, change] of changes) {
          const tab = representatives.get(key);
          if (
            tab &&
            !!tab.favorite === change.favorite &&
            !lockedGroup(tab) &&
            tab.sessionChromeCollapsed === change.source
          )
            valid.set(key, change);
        }
        let changed = false;
        const next = current.map((tab) => {
          const change = valid.get(groupExpansionKey(tab));
          if (
            !change ||
            tab.archived ||
            lockedGroup(tab) ||
            tab.sessionChromeCollapsed === !change.expanded
          )
            return tab;
          changed = true;
          return { ...tab, sessionChromeCollapsed: !change.expanded };
        });
        if (changed) AppManager.set(next);
      } catch (error) {
        setOverrides((previous) => {
          const next = new Map(previous);
          changes.forEach((_, key) => next.delete(key));
          return next;
        });
        errorHandler.current(error);
      }
    };
    let idle: number | undefined;
    let frame: number | undefined;
    let task: ReturnType<typeof setTimeout> | undefined;
    const settle = setTimeout(() => {
      if (window.requestIdleCallback) {
        idle = window.requestIdleCallback(flush, { timeout: 500 });
      } else {
        frame = requestAnimationFrame(() => {
          task = setTimeout(flush, 0);
        });
      }
    }, GROUP_EXPANSION_SAVE_DELAY);
    return () => {
      clearTimeout(settle);
      clearTimeout(task);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [overrides]);
  const setExpanded = (
    items: IApp[],
    expanded: boolean,
    persistLegacy = false,
  ) => {
    const changes = new Map<string, Expansion>();
    for (const item of items) {
      if (lockedGroup(item) || item.archived) continue;
      const key = groupExpansionKey(item);
      if (expanded) automaticCollapse.current?.touch(key);
      const value = { source: item.sessionChromeCollapsed, favorite: !!item.favorite, expanded };
      if (
        value.source !== undefined ||
        persistLegacy ||
        pending.current.has(key)
      )
        pending.current.set(key, value);
      changes.set(key, value);
    }
    if (!changes.size) return;
    setOverrides((previous) => new Map([...previous, ...changes]));
  };
  collapse.current = (keys) => {
    const targets = new Set(keys);
    setExpanded(
      [...groups.values()].filter((item) =>
        targets.has(groupExpansionKey(item)),
      ),
      false,
      true,
    );
  };
  return {
    touch(item: IApp) {
      automaticCollapse.current?.touch(groupExpansionKey(item));
    },
    interact(item: IApp, held: boolean) {
      automaticCollapse.current?.hold(groupExpansionKey(item), held);
    },
    isExpanded(item: IApp) {
      const override = overrides.get(groupExpansionKey(item));
      return override && override.source === item.sessionChromeCollapsed
        ? override.expanded
        : item.sessionChromeCollapsed === false;
    },
    setExpanded(item: IApp, expanded: boolean, persistLegacy = false) {
      setExpanded([item], expanded, persistLegacy);
    },
    collapseAll(spaceId: string) {
      setExpanded(
        [...groups.values()].filter(
          (item) => !item.favorite && (item.spaceId || 'default') === spaceId,
        ),
        false,
        true,
      );
    },
  };
}
