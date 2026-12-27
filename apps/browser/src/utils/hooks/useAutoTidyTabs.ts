import { useLayoutEffect, useRef } from 'react';
import { tidyGroupTabs } from '../../browser/tabBranches';
import type { IApp } from '../../types';
import { AppManager } from '../AppManager';
import { SpaceManager, type Space } from '../SpaceManager';
import { lockedGroup } from '../groupAccess';

type Visit = { key: string; space: string; initial: IApp[] };
type Pending = { visit: Visit; cancel: () => void };

/** Reuse the sidebar index. A visit holds one existing array, never a workspace copy. */
export function useAutoTidyTabs(
  active: Space,
  groupId: string | undefined,
  groups: Map<string, IApp[]>,
  nesting: boolean,
  report: (message: string) => void,
) {
  const current = useRef<Visit | undefined>(undefined);
  const jobs = useRef(new Map<string, Pending>());
  const latest = useRef(groups);
  const key =
    active.autoTidyTabs !== false && nesting && groupId
      ? `${active.id}:${groupId}`
      : undefined;
  useLayoutEffect(() => {
    latest.current = groups;
    const previous = current.current;
    if (previous?.key === key) return;
    const pending = jobs.current.get(key || '');
    if (pending) {
      pending.cancel();
      jobs.current.delete(pending.visit.key);
    }
    current.current = key
      ? pending?.visit || {
          key,
          space: active.id,
          initial: groups.get(key) || [],
        }
      : undefined;
    if (
      !previous ||
      !nesting ||
      (previous.space === active.id && active.autoTidyTabs === false)
    )
      return;
    const members = groups.get(previous.key);
    if (!members || members.length < 2 || members === previous.initial) return;
    // Metadata-only updates can replace arrays. Compare IDs only after leaving.
    if (
      members.length === previous.initial.length &&
      members.every((tab, i) => tab.id === previous.initial[i].id)
    )
      return;
    const flush = () => {
      jobs.current.delete(previous.key);
      const tabs = latest.current.get(previous.key);
      if (!tabs || tabs.length < 2 || lockedGroup(tabs[0])) return;
      const before = new Set(previous.initial.map((tab) => tab.id));
      const added = new Set(
        members.filter((tab) => !before.has(tab.id)).map((tab) => tab.id),
      );
      if (!added.size) return;
      try {
        // Recheck the live records and setting before committing any change.
        if (tidyGroupTabs(tabs, tabs[0], added) === tabs) return;
        if (
          !SpaceManager.getAll().some(
            (space) => space.id === previous.space && space.autoTidyTabs !== false,
          )
        )
          return;
        const all = AppManager.getAll();
        const next = tidyGroupTabs(all, tabs[0], added);
        if (next !== all) AppManager.set(next);
      } catch (error) {
        report(String(error));
      }
    };
    const idle = window.requestIdleCallback(flush, { timeout: 1500 });
    jobs.current.set(previous.key, {
      visit: previous,
      cancel: () => window.cancelIdleCallback(idle),
    });
  }, [key, active.id, active.autoTidyTabs, nesting, groups, report]);

  useLayoutEffect(() => {
    const pending = jobs.current;
    return () => {
      pending.forEach((job) => job.cancel());
      pending.clear();
      current.current = undefined;
    };
  }, [nesting]);
}
