import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { aiGroupId } from '../../browser/aiGroups';
import { browser } from '../../browser/client';
import {
  rememberLinkRoute,
  type LinkRoutingRule,
} from '../../browser/linkRouting';
import type { IApp } from '../../types';
import { AppManager } from '../AppManager';
import { commandDestination } from '../commandNavigation';
import {
  groupAccessAction,
  lockedGroup,
  type useGroupAccess,
} from '../groupAccess';
import { windowWorkspace } from '../windowWorkspace';
import { STORAGE_KEY } from '../constant';
import { LocalStorage } from '../LocalStorage';
import { loginProfileKey } from '../groups';
import { groupSiteIndex, webHostname } from '../groupSiteIndex';
import { isQuickTab, quickTabSource } from '../quickTabs';
import { SpaceManager, type Space } from '../SpaceManager';

/** Sidebar, file and external opens must all preserve the selected group's identity. */
export function openLinkTab(
  apps: IApp[],
  source: IApp | undefined,
  url: URL,
  spaceId: string,
) {
  if (source && lockedGroup(source))
    throw new Error('Unlock the group to open this link.');
  const { existing, app } = commandDestination(
    apps,
    source,
    url.href,
    !source,
    spaceId,
  );
  if (existing) return existing;
  if (!app) throw new Error('Could not create a tab.');
  if (source)
    Object.assign(app, {
      favorite: source.favorite,
      pinned: source.pinned,
      sessionSlug: source.sessionSlug,
    });
  AppManager.add(app);
  return app;
}

export function useExternalLinks(
  apps: IApp[],
  spaces: Space[],
  access: ReturnType<typeof useGroupAccess>,
  select: (tab: IApp) => void,
  report: (message: string) => void,
) {
  const [rules, setRules] = useState<LinkRoutingRule[] | null>();
  const [queue, setQueue] = useState<URL[]>([]);
  const [asking, setAsking] = useState<URL>();
  const [url] = queue;
  const handled = useRef<URL | undefined>(undefined);
  const enqueue = useCallback(
    (link: URL) => setQueue((items) => [...items, link]),
    [],
  );
  const finish = useCallback(() => {
    setQueue((items) => items.slice(1));
    setAsking(undefined);
  }, []);
  // The next link can arrive before APP_LIST_UPDATE returns over IPC.
  // Cache a fresh snapshot for the whole queue, checking storage only on
  // incoming links or workspace changes, never on keystrokes or idle renders.
  const readIndex = useMemo(() => {
    let raw: string | undefined | null;
    let cached: ReturnType<typeof groupSiteIndex> | undefined;
    let workspace = windowWorkspace.state();
    return (visible: IApp[]) => {
      // Detached windows have an in-memory list instead of the main store.
      const state = windowWorkspace.state();
      if (state?.kind === 'temporary') return groupSiteIndex(visible, spaces);
      const latest = LocalStorage.get(STORAGE_KEY.USER_APPS);
      if (!cached || latest !== raw || state !== workspace) {
        workspace = state;
        raw = latest;
        cached = groupSiteIndex(AppManager.getAll(), spaces);
      }
      return cached;
    };
  }, [spaces]);
  const index = useMemo(() => url && readIndex(apps), [url, readIndex, apps]);

  useEffect(() => {
    if (!url) {
      handled.current = undefined;
      return;
    }
    if (
      !index ||
      handled.current === url ||
      rules === undefined ||
      !access.ready
    )
      return;
    handled.current = url;
    const route = rules && index.destination(url, rules);
    if (
      !route ||
      access.error ||
      (route.source && lockedGroup(route.source, access))
    ) {
      setAsking(url);
      return;
    }
    try {
      const candidates = route.source
        ? index.groups.get(aiGroupId(route.source))?.tabs
        : undefined;
      select(openLinkTab(candidates || apps, route.source, url, route.spaceId));
      finish();
    } catch {
      setAsking(url);
    }
  }, [url, index, rules, access, select, apps, finish]);

  const choose = async (
    source: IApp | undefined,
    spaceId: string,
    remember: boolean,
  ) => {
    if (!url || asking !== url) return;
    if (source && lockedGroup(source)) {
      try {
        await groupAccessAction('unlock', source);
      } catch {
        throw new Error(
          'The group is still locked. Try again or choose another group.',
        );
      }
    }
    // The chooser may have stayed open through a workspace change or authentication.
    const fresh = AppManager.getAll();
    if (!SpaceManager.getAll().some((space) => space.id === spaceId))
      throw new Error('That space is no longer available.');
    let target = source;
    if (source) {
      target = isQuickTab(source)
        ? quickTabSource(spaceId)
        : fresh.find(
            (tab) =>
              !tab.archived &&
              aiGroupId(tab) === aiGroupId(source) &&
              loginProfileKey(tab) === loginProfileKey(source),
          );
      if (!target)
        throw new Error('That group has changed. Choose a group again.');
    }
    const opened = openLinkTab(fresh, target, url, spaceId);
    select(opened);
    if (remember && !isQuickTab(opened)) {
      try {
        const latest = await browser.preferences('get');
        const linkRoutingRules = rememberLinkRoute(
          latest.linkRoutingRules || [],
          webHostname(url),
          opened,
        );
        const saved = await browser.preferences('update', { linkRoutingRules });
        setRules(saved.linkRoutingRules);
      } catch {
        report(
          'Link opened. Could not save the rule. Check Link Routing in Settings.',
        );
      }
    }
    finish();
  };
  return {
    enqueue,
    setRules,
    dialog: asking &&
      index && {
        url: asking,
        index,
        choose,
        dismiss: finish,
        pending: queue.length,
        canRemember: !!rules && rules.length < 100,
      },
  };
}
