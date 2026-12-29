import { useLayoutEffect, useRef } from 'react';
import { tabParentId, tidyGroupTabs } from '../../browser/tabBranches';
import type { IApp } from '../../types';
import { AppManager } from '../AppManager';
import { SpaceManager, type Space } from '../SpaceManager';
import { lockedGroup } from '../groupAccess';

type Visit = { key: string; space: string };
type Checked = Map<string, string>;
/** A closed parent leaves its nested tabs loose without changing their URLs. */
const fingerprint = (tab: IApp) => `${tabParentId(tab) || ''} ${tab.url}`;

/** Compare against the last completed pass, not membership at focus time.
 * A group can gain pages before its first visit or while another group is open. */
export function useAutoTidyTabs(
  active: Space,
  groupId: string | undefined,
  groups: Map<string, IApp[]>,
  nesting: boolean,
  report: (message: string) => void,
) {
  const current = useRef<Visit | undefined>(undefined);
  const lastLeft = useRef<Visit | undefined>(undefined);
  const jobs = useRef(new Map<string, number>());
  const checked = useRef(new Map<string, Checked>());
  const latest = useRef(groups);
  const key =
    active.autoTidyTabs !== false && nesting && groupId
      ? `${active.id}:${groupId}`
      : undefined;

  useLayoutEffect(() => {
    const changed = latest.current !== groups;
    latest.current = groups;
    if (!nesting) return;
    const previous = current.current;
    const leaving = previous?.key !== key;
    if (leaving) {
      if (key) {
        const pending = jobs.current.get(key);
        if (pending !== undefined) window.cancelIdleCallback(pending);
        jobs.current.delete(key);
      }
      current.current = key ? { key, space: active.id } : undefined;
      if (previous) lastLeft.current = previous;
    }
    // Keep just the last group eligible for late navigation. A redirect can
    // replace a real URL as well as about:blank after the first idle pass.
    const visit = lastLeft.current;
    if (
      !visit ||
      visit.key === key ||
      (!leaving && !changed) ||
      jobs.current.has(visit.key)
    )
      return;
    if (visit.space === active.id && active.autoTidyTabs === false) {
      checked.current.delete(visit.key);
      lastLeft.current = undefined;
      return;
    }
    const members = groups.get(visit.key);
    if (!members || members.length < 2) {
      checked.current.delete(visit.key);
      return;
    }
    const before = checked.current.get(visit.key);
    if (
      before &&
      before.size === members.length &&
      members.every((t) => before.get(t.id) === fingerprint(t))
    )
      return;

    const idle = window.requestIdleCallback(
      () => {
        jobs.current.delete(visit.key);
        const tabs = latest.current.get(visit.key);
        if (!tabs || tabs.length < 2 || tabs.some((tab) => lockedGroup(tab)))
          return;
        // Only an explicit move to the main list keeps a tab out.
        const candidates = new Set(
          tabs.filter((tab) => tab.parentTabId !== null).map((tab) => tab.id),
        );
        const fresh = new Set(
          tabs
            .filter((tab) => before?.get(tab.id) !== fingerprint(tab))
            .map((tab) => tab.id),
        );
        try {
          const tidied = tidyGroupTabs(tabs, tabs[0], candidates, fresh);
          if (tidied !== tabs) {
            if (
              !SpaceManager.getAll().some(
                (s) => s.id === visit.space && s.autoTidyTabs !== false,
              )
            )
              return;
            const all = AppManager.getAll();
            const next = tidyGroupTabs(all, tabs[0], candidates, fresh);
            if (next !== all) AppManager.set(next);
          }
          const cache = checked.current;
          cache.delete(visit.key);
          if (cache.size >= 64) cache.delete(cache.keys().next().value!);
          cache.set(visit.key, new Map(tidied.map((t) => [t.id, fingerprint(t)])));
        } catch (error) {
          report(String(error));
        }
      },
      { timeout: 1500 },
    );
    jobs.current.set(visit.key, idle);
  }, [key, active.id, active.autoTidyTabs, nesting, groups, report]);

  useLayoutEffect(() => {
    const pending = jobs.current;
    const cache = checked.current;
    return () => {
      pending.forEach((id) => window.cancelIdleCallback(id));
      pending.clear();
      cache.clear();
      current.current = undefined;
      lastLeft.current = undefined;
    };
  }, [nesting]);
}
