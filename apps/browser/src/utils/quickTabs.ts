import type { IApp } from '../types';
import { DISPOSABLE_PROFILE_PREFIX } from './groups';
import { windowWorkspace } from './windowWorkspace';

/**
 * Quick tabs are short-lived tabs for a search or a quick look. Each space's
 * quick tabs behave like one group: they share a login and are kept on this
 * Mac across restarts, but they are never synced, archived or listed as a
 * group, and they close after the chosen time unused. Private and temporary
 * windows keep them in memory with a throwaway login instead.
 * See Design.md, "Quick tabs".
 */
export const QUICK_GROUP_PREFIX = 'quick:';
export const QUICK_TAB_LIMIT = 10;
export const QUICK_TABS_NAME = 'Quick tabs';
export const QUICK_TABS_STORAGE_KEY = 'kudiumbrowser-quick-tabs';
export const quickTabCloseChoices = ['1h', '12h', '1d', '1w', 'custom', 'never'] as const;
export type QuickTabClose = (typeof quickTabCloseChoices)[number];
/** Longest custom time: 30 days. */
export const QUICK_TAB_MAX_CLOSE_MINUTES = 30 * 24 * 60;
const minute = 60 * 1000;
const closeAfter: Record<Exclude<QuickTabClose, 'custom'>, number> = {
  '1h': 60 * minute,
  '12h': 12 * 60 * minute,
  '1d': 24 * 60 * minute,
  '1w': 7 * 24 * 60 * minute,
  never: Infinity,
};

export const isQuickTab = (tab: Pick<IApp, 'sessionId'>) =>
  typeof tab.sessionId === 'string' && tab.sessionId.startsWith(QUICK_GROUP_PREFIX);
export const quickGroupId = (spaceId: string) => `${QUICK_GROUP_PREFIX}${spaceId}`;

/** Private and temporary windows keep quick tabs, and their login, in memory. */
export const quickTabsPersist = () => {
  const state = windowWorkspace.state();
  if (state?.private || state?.kind === 'temporary') return false;
  try {
    return !new URL(window.location.href).searchParams.has('private');
  } catch {
    return true;
  }
};
// One per window load, so a private window's quick login is never reused.
const windowRun =
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
/** Throwaway logins of private windows; wiped when their last quick tab closes. */
export const QUICK_PROFILE_PREFIX = `${DISPOSABLE_PROFILE_PREFIX}quick-`;
/** Lasting login shared by one space's quick tabs, like a group's. */
export const SAVED_QUICK_PROFILE_PREFIX = 'quick-';
export const quickProfile = (spaceId: string, persist = quickTabsPersist()) =>
  persist
    ? `${SAVED_QUICK_PROFILE_PREFIX}${spaceId}`
    : `${QUICK_PROFILE_PREFIX}${windowRun}-${spaceId}`;
/** A private window's throwaway quick login. */
export const isQuickProfile = (profile: string | undefined) =>
  typeof profile === 'string' && profile.startsWith(QUICK_PROFILE_PREFIX);

/** The destination used to open a new quick tab, e.g. from the command palette. */
export function quickTabSource(spaceId: string): IApp {
  return {
    id: `${QUICK_GROUP_PREFIX}source:${spaceId}`,
    sessionId: quickGroupId(spaceId),
    sessionProfileId: quickProfile(spaceId),
    sessionName: QUICK_TABS_NAME,
    sessionNameCustom: true,
    spaceId,
    name: QUICK_TABS_NAME,
    url: 'about:blank',
    icon: '',
  };
}

/** Make any tab request a well-formed quick tab of its space. */
export function normalizeQuickTab(tab: IApp, now = Date.now()): IApp {
  const spaceId = tab.spaceId || tab.sessionId!.slice(QUICK_GROUP_PREFIX.length) || 'default';
  return {
    ...tab,
    sessionId: quickGroupId(spaceId),
    sessionProfileId: quickProfile(spaceId),
    sessionName: QUICK_TABS_NAME,
    sessionNameCustom: true,
    sessionNameGenerated: false,
    spaceId,
    folderId: undefined,
    pinned: true,
    favorite: false,
    tabFavorite: false,
    tabPinned: false,
    archived: false,
    archivedAt: undefined,
    quickTabUsedAt: tab.quickTabUsedAt ?? now,
  };
}

let memoryTabs: IApp[] = [];
let storedTabs: { raw: string; tabs: IApp[] } | undefined;
const readTabs = (): IApp[] => {
  if (!quickTabsPersist()) return memoryTabs;
  const raw = localStorage.getItem(QUICK_TABS_STORAGE_KEY) || '[]';
  if (storedTabs?.raw === raw) return storedTabs.tabs;
  let tabs: IApp[] = [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed))
      tabs = parsed
        .filter(
          (tab): tab is IApp =>
            !!tab &&
            typeof tab === 'object' &&
            typeof tab.id === 'string' &&
            typeof tab.url === 'string' &&
            isQuickTab(tab)
        )
        .map((tab) => normalizeQuickTab(tab));
  } catch {
    tabs = [];
  }
  storedTabs = { raw, tabs };
  return tabs;
};
const writeTabs = (tabs: IApp[]) => {
  if (!quickTabsPersist()) {
    memoryTabs = tabs;
    return;
  }
  const raw = JSON.stringify(tabs);
  // Group saves pass the quick tabs through too; write only real changes.
  if (raw !== (localStorage.getItem(QUICK_TABS_STORAGE_KEY) || '[]'))
    localStorage.setItem(QUICK_TABS_STORAGE_KEY, raw);
  storedTabs = { raw, tabs };
};
/** This Mac's quick tabs (or a private window's), oldest first. */
export const quickTabStore = {
  /** The stored list itself; the same object until the quick tabs change. */
  source: (): readonly IApp[] => readTabs(),
  all: () => readTabs().map((tab) => ({ ...tab })),
  /**
   * Replace the quick tabs. Closing a quick tab removes it: a closed
   * (archived) quick tab is dropped instead of kept. Each space keeps at most
   * QUICK_TAB_LIMIT, closing the least recently used.
   */
  replace(next: IApp[], now = Date.now()) {
    const open = next.filter((tab) => !tab.archived).map((tab) => normalizeQuickTab(tab, now));
    const bySpace = new Map<string, IApp[]>();
    open.forEach((tab) => bySpace.set(tab.spaceId!, [...(bySpace.get(tab.spaceId!) || []), tab]));
    const dropped = new Set<string>();
    bySpace.forEach((tabs) => {
      [...tabs]
        .sort((a, b) => (a.quickTabUsedAt || 0) - (b.quickTabUsedAt || 0))
        .slice(0, Math.max(0, tabs.length - QUICK_TAB_LIMIT))
        .forEach((tab) => dropped.add(tab.id));
    });
    writeTabs(open.filter((tab) => !dropped.has(tab.id)));
  },
  clear() {
    memoryTabs = [];
    storedTabs = undefined;
    if (quickTabsPersist()) localStorage.removeItem(QUICK_TABS_STORAGE_KEY);
  },
  /** Record that a quick tab was shown; its close timer starts again. */
  touch(id: string | undefined, now = Date.now()) {
    const tabs = readTabs();
    if (!id || !tabs.some((tab) => tab.id === id)) return;
    writeTabs(tabs.map((tab) => (tab.id === id ? { ...tab, quickTabUsedAt: now } : tab)));
  },
};

/** Quick tabs to close because they have not been used for the chosen time. */
export function expiredQuickTabs(
  tabs: IApp[],
  choice: QuickTabClose,
  shownIds: Set<string>,
  now = Date.now(),
  customMinutes = 12 * 60
) {
  const limit =
    choice === 'custom'
      ? Math.min(Math.max(1, customMinutes), QUICK_TAB_MAX_CLOSE_MINUTES) * minute
      : closeAfter[choice] ?? closeAfter['12h'];
  return tabs.filter(
    (tab) =>
      isQuickTab(tab) &&
      !shownIds.has(tab.id) &&
      now - (tab.quickTabUsedAt || now) >= limit
  );
}
