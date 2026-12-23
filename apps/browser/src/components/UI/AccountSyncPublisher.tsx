import { useEffect, useMemo, useRef } from 'react';
import { browser } from '../../browser/client';
import { IApp, BrowserState } from '../../types';
import { AppManager } from '../../utils/AppManager';
import { windowWorkspace } from '../../utils/windowWorkspace';
import { SpaceManager, useSpaces } from '../../utils/SpaceManager';
import { assertGroupChanges } from '../../utils/groupAccess';

export function AccountSyncPublisher({
  tabs,
  states,
}: {
  tabs: IApp[];
  states: Record<string, BrowserState>;
}) {
  const { spaces } = useSpaces();
  const revision = useRef(0);
  const syncAllowed = useRef(true);
  const publishRef = useRef<() => void>(() => {});
  const pendingUrls = useRef(new Map<string, { before?: string; after: string }>());
  // Audio/loading/title updates should not republish unchanged workspace URLs.
  const currentUrlsJSON = JSON.stringify(
    Object.fromEntries(
      Object.entries(states).map(([id, state]) => [id, state.url]),
    ),
  );
  const currentUrls = useMemo(
    () => JSON.parse(currentUrlsJSON),
    [currentUrlsJSON],
  );
  publishRef.current = () => {
    const workspace = windowWorkspace.state();
    if (!syncAllowed.current || workspace?.private || workspace?.secondary || workspace?.kind === 'temporary') return;
    const input = () => {
      const urls = { ...currentUrls };
      for (const [id, pending] of pendingUrls.current) {
        if (urls[id] === pending.before) urls[id] = pending.after;
        else pendingUrls.current.delete(id);
      }
      return { apps: AppManager.getStored(), spaces: SpaceManager.getAll(), currentUrls: urls };
    };
    const source = input();
    const fingerprint = JSON.stringify(source);
    const request = ++revision.current;
    browser.accountSync('snapshot', source).then(async (result) => {
      if (!syncAllowed.current || !('apps' in result) || !result.syncToken || request !== revision.current ||
          fingerprint !== JSON.stringify(input())) return;
      const previousApps = AppManager.getStored();
      const previousSpaces = SpaceManager.getAll();
      try {
        assertGroupChanges(previousApps, result.apps);
        AppManager.set(result.apps, { shared: true });
        try { SpaceManager.set(result.spaces); }
        catch (error) {
          AppManager.set(previousApps, { shared: true });
          SpaceManager.set(previousSpaces);
          throw error;
        }
        const activeSpace = SpaceManager.activeId();
        if (!result.spaces.some((space) => space.id === activeSpace) ||
            (!previousApps.some((tab) => /^https?:\/\//.test(tab.url)) &&
             !result.apps.some((tab) => (tab.spaceId || 'default') === activeSpace))) {
          const first = result.apps.find((tab) => !tab.archived)?.spaceId || result.spaces[0]?.id;
          if (first) SpaceManager.select(first);
        }
        for (const tab of result.apps) if (currentUrls[tab.id] !== tab.url)
          pendingUrls.current.set(tab.id, { before: currentUrls[tab.id], after: tab.url });
        await browser.accountSync('workspace-applied', { syncToken: result.syncToken });
      } catch {
        await browser.accountSync('workspace-apply-failed', { syncToken: result.syncToken });
      }
      return undefined;
    }).catch(() => {});
  };
  useEffect(() => {
    const online = () => {
      if (windowWorkspace.state()?.private) return;
      browser.accountSync('network-restored').catch(() => {});
    };
    window.addEventListener('online', online);
    const off = browser.onAccountSyncWorkspace(() => publishRef.current());
    const offPreferences = browser.onPreferences((preferences) => {
      revision.current += 1;
      syncAllowed.current = preferences.cloudSync.enabled && preferences.cloudSync.provider === 'kudiumbrowser';
      if (syncAllowed.current) publishRef.current();
    });
    return () => {
      revision.current += 1;
      window.removeEventListener('online', online);
      off();
      offPreferences();
    };
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      publishRef.current();
    }, 500);
    return () => clearTimeout(timer);
  }, [tabs, spaces, currentUrls]);
  return null;
}
