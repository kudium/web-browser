import {
  expiredRecord,
  retentionCutoff,
} from '../browser/systemSpaceRetention';
import { lockedGroup, protectedGroup, assertGroupChanges } from './groupAccess';
import { EVENT_KEY, STORAGE_KEY } from './constant';
import { LocalStorage } from './LocalStorage';
import { IApp } from '../types';
import { eventBus } from './EventBus';
import { migrateGroupNames } from './groups';
import { assignGroupSlugs } from '../browser/aiGroups';
import { readSavedList, writeSavedList } from './storageRecovery';
import { windowWorkspace } from './windowWorkspace';
import { prepareCollectionGroups } from './collectionGroups';
import { normalizeFocusColor } from './focusColor';
import { insertTabAfter } from './tabNeighbors';
import { cachedWebsiteIcon } from '../browser/siteIcons';
import { loginProfileKey } from './groups';
import { QUICK_TABS_STORAGE_KEY, isQuickTab, normalizeQuickTab, quickTabStore } from './quickTabs';

// Storage remains authoritative across windows and direct layout restores.
// Cache only successful normalization; return independent mutable records.
let savedApps: { raw: string; normalized: string } | undefined;

/** Quick tabs have their own local list; it is never synced with the groups. */
const saved = (tabs: IApp[]) => tabs.filter((tab) => !isQuickTab(tab));
const quick = (tabs: IApp[]) => tabs.filter(isQuickTab);
const quickChanged = () => eventBus.dispatch(EVENT_KEY.APP_LIST_UPDATE);
// Other windows show the same quick tabs.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key === QUICK_TABS_STORAGE_KEY) quickChanged();
  });

export const AppManager = {
  commitWindowTabs(tabs: IApp[], removed: string[]) {
    const ids = new Set([...removed, ...tabs.map((tab) => tab.id)]);
    writeSavedList(STORAGE_KEY.USER_APPS, [
      ...AppManager.getStored().filter((tab) => !ids.has(tab.id)),
      ...saved(tabs),
    ]);
    eventBus.dispatch(EVENT_KEY.APP_LIST_UPDATE);
  },
  removeDeleted(ids: string[]) {
    const removed = new Set(ids);
    const current = AppManager.getAll();
    const next = current.filter((item) => !removed.has(item.id));
    if (next.length === current.length) return;
    if (quick(current).length !== quick(next).length) quickTabStore.replace(quick(next));
    if (saved(current).length === saved(next).length) {
      quickChanged();
      return;
    }
    const result = windowWorkspace.save(AppManager.getStored(), saved(next));
    writeSavedList(STORAGE_KEY.USER_APPS, result);
    if (LocalStorage.get(STORAGE_KEY.USER_APPS) !== JSON.stringify(result))
      throw new Error(
        'Group data was removed, but its saved tabs could not be updated. Restart to retry layout cleanup.'
      );
    eventBus.dispatch(EVENT_KEY.APP_LIST_UPDATE);
  },
  restore(item: IApp): IApp {
    const restored = {
      ...item,
      archived: false,
      archivedAt: undefined,
      openerTabId: undefined,
      parentTabId: item.parentTabId === undefined ? item.openerTabId : item.parentTabId,
      restorationId: crypto.randomUUID(),
    };
    AppManager.update('id', item.id, restored);
    return restored;
  },
  update(id: keyof IApp, value: any, newApp: IApp, options?: { observedURLTabId: string }) {
    const existingApps = AppManager.getAll();
    const index = AppManager.getIndex(id, value, existingApps);
    existingApps[index] = newApp;
    AppManager.set(existingApps, options);
  },

  getBy: (
    key: keyof IApp,
    value: string,
    optionalList?: IApp[]
  ): IApp | undefined => {
    const apps = optionalList || AppManager.getAll();
    return apps.find((app) => app[key] === value);
  },

  getIndex: (key: keyof IApp, value: string, optionalList?: IApp[]): number => {
    const apps = optionalList || AppManager.getAll();
    return apps.findIndex((app) => app[key] === value);
  },

  getAll: (): IApp[] =>
    windowWorkspace.state()?.kind === 'temporary'
      ? windowWorkspace.visible(AppManager.getStored())
      : [...windowWorkspace.visible(AppManager.getStored()), ...quickTabStore.all()],
  getStored: (): IApp[] => {
    const raw = LocalStorage.get(STORAGE_KEY.USER_APPS);
    if (raw && savedApps?.raw === raw)
      return JSON.parse(savedApps.normalized) as IApp[];
    savedApps = undefined;
    const stored = readSavedList(STORAGE_KEY.USER_APPS, (value) => {
      const app = value as IApp | null;
      return (
        !!app &&
        typeof app.id === 'string' &&
        typeof app.name === 'string' &&
        typeof app.url === 'string' &&
        ['sessionId', 'sessionProfileId', 'spaceId', 'folderId'].every(
          (key) =>
            (app as any)[key] === undefined ||
            typeof (app as any)[key] === 'string'
        )
      );
    }).map((value) => {
      const app = value as IApp;
      const next = {
        ...app,
        parentTabId: app.parentTabId === undefined ? app.openerTabId : app.parentTabId,
        icon: typeof app.icon === 'string' ? app.icon : '',
        tags: Array.isArray(app.tags)
          ? [
              ...new Set(
                app.tags.filter(
                  (tag) => typeof tag === 'string' && tag.length <= 100
                )
              ),
            ].slice(0, 50)
          : undefined,
      };
      if (next.parentTabId !== null && typeof next.parentTabId !== 'string') delete next.parentTabId;
      if (typeof next.tabLinksCollapsed !== 'boolean') delete next.tabLinksCollapsed;
      if (typeof next.tabFavorite !== 'boolean') delete next.tabFavorite;
      for (const key of ['favoriteOrder', 'tabFavoriteOrder'] as const)
        if (!Number.isSafeInteger(next[key]) || next[key]! < 0) delete next[key];
      (
        [
          'sessionId',
          'sessionProfileId',
          'protectionGroupId',
          'extensionInstallTarget',
          'sessionName',
          'sessionChromeColor',
          'sessionSlug',
          'sessionIconEmoji',
          'sessionIconImage',
          'sessionHomeURL',
          'tabDefaultURL',
          'spaceId',
          'folderId',
          'customName',
          'customIconEmoji',
          'customIconImage',
          'restorationId',
        ] as const
      ).forEach((key) => {
        if (typeof next[key] !== 'string') delete next[key];
      });
      for (const key of ['focusColor', 'sessionFocusColor'] as const) {
        const color = normalizeFocusColor(next[key]);
        if (color) next[key] = color;
        else delete next[key];
      }
      if (next.groupDisplay !== 'stack' && next.groupDisplay !== 'folder')
        delete next.groupDisplay;
      if (next.sessionMode !== 'separate' && next.sessionMode !== 'collection')
        delete next.sessionMode;
      return next;
    });
    const migrated = assignGroupSlugs(
      migrateGroupNames(prepareCollectionGroups(stored, stored))
    );
    if (
      migrated !== stored &&
      LocalStorage.get(`${STORAGE_KEY.USER_APPS}.recovery`) !==
        LocalStorage.get(STORAGE_KEY.USER_APPS)
    ) {
      try {
        writeSavedList(STORAGE_KEY.USER_APPS, migrated);
      } catch {
        // Keep startup usable without overwriting an unprotected original.
      }
    }
    // Failed migration or damaged data must retry recovery on later reads.
    // A second storage read also avoids caching an intervening replacement.
    const normalized = JSON.stringify(migrated);
    const current = LocalStorage.get(STORAGE_KEY.USER_APPS);
    if (current && current === normalized)
      savedApps = { raw: current, normalized };
    return migrated;
  },

  add: (app: IApp, sourceId = app?.openerTabId) => {
    if (!app) return;
    if (isQuickTab(app)) {
      const tabs = quickTabStore.all();
      const next = normalizeQuickTab({ ...app, quickTabUsedAt: Date.now() });
      if (!next.icon) next.icon = cachedWebsiteIcon(AppManager.getAll(), next.url, loginProfileKey(next));
      quickTabStore.replace(sourceId ? insertTabAfter(tabs, sourceId, next) : [...tabs, next]);
      window.electron?.telemetry?.feature('tab_created');
      quickChanged();
      return;
    }
    const existingApps = AppManager.getAll();
    if (app.archived) app.archivedAt = Date.now();
    app.position = existingApps.length + 1;
    app.sessionId = app.sessionId || crypto.randomUUID();
    app.spaceId =
      app.spaceId ||
      localStorage.getItem('kudiumbrowser-active-space') ||
      'default';
    app.pinned = app.pinned ?? true;
    app.sessionName = app.sessionName || app.name;
    if (!app.icon) app.icon = cachedWebsiteIcon(existingApps, app.url, loginProfileKey(app));
    const [prepared] = prepareCollectionGroups([app], existingApps);
    assertGroupChanges(existingApps, [...existingApps, prepared]);
    const next = sourceId
      ? insertTabAfter(existingApps, sourceId, prepared)
      : [...existingApps, prepared];
    writeSavedList(
      STORAGE_KEY.USER_APPS,
      assignGroupSlugs(
        windowWorkspace.save(AppManager.getStored(), saved(next))
      )
    );
    window.electron?.telemetry?.feature('tab_created');
    // Broadcast update
    eventBus.dispatch(EVENT_KEY.APP_LIST_UPDATE);
  },

  pruneArchive(days: number, now = Date.now()) {
    if (windowWorkspace.state()?.kind === 'temporary') return;
    const cutoff = retentionCutoff(days, now);
    if (cutoff === undefined) return;
    const current = AppManager.getAll();
    const next = current
      .filter(
        (item) =>
          !item.archived ||
          lockedGroup(item) ||
          protectedGroup(item) ||
          !expiredRecord(item.archivedAt, cutoff)
      )
      .map((item) =>
        item.archived && !lockedGroup(item) && !Number.isFinite(item.archivedAt)
          ? { ...item, archivedAt: now }
          : item
      );
    if (JSON.stringify(next) !== JSON.stringify(current)) AppManager.set(next);
  },
  set(allTabs: IApp[], options?: { shared?: boolean; observedURLTabId?: string }) {
    // Synced and shared lists never contain quick tabs.
    if (!options?.shared) quickTabStore.replace(quick(allTabs));
    let dataList = saved(allTabs);
    const previous = options?.shared ? AppManager.getStored() : saved(AppManager.getAll());
    const byId = new Map(previous.map((item) => [item.id, item]));
    dataList = dataList.map((item) => {
      if (lockedGroup(item)) return item;
      if (!item.archived)
        return item.archivedAt === undefined
          ? item
          : { ...item, archivedAt: undefined };
      const prior = byId.get(item.id);
      return {
        ...item,
        archivedAt: prior?.archived
          ? Number.isFinite(item.archivedAt)
            ? item.archivedAt
            : Number.isFinite(prior.archivedAt)
            ? prior.archivedAt
            : Date.now()
          : Date.now(),
      };
    });
    const prepared = prepareCollectionGroups(dataList, previous);
    assertGroupChanges(previous, prepared);
    writeSavedList(
      STORAGE_KEY.USER_APPS,
      assignGroupSlugs(options?.shared ? prepared : windowWorkspace.save(AppManager.getStored(), prepared, options?.observedURLTabId))
    );
    // On App Updated
    eventBus.dispatch(EVENT_KEY.APP_LIST_UPDATE);
  },
};

export const ScreenManager = {
  getLastAppId: () => LocalStorage.get(STORAGE_KEY.USER_LAST_APP_ID),
  saveLastAppId: (id: string) =>
    LocalStorage.set(STORAGE_KEY.USER_LAST_APP_ID, id),
  getLastAppUrl: () => {
    return LocalStorage.get(STORAGE_KEY.USER_LAST_SCREENS);
  },

  saveLastAppUrl: (url: string) => {
    LocalStorage.set(STORAGE_KEY.USER_LAST_SCREENS, url);
  },
};
