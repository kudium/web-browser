import { AppManager } from '../utils/AppManager';
import { STORAGE_KEY } from '../utils/constant';
import { tabGroups, profilePartition, isDisposableProfile } from '../utils/groups';
import {
  QUICK_TAB_LIMIT,
  QUICK_TABS_STORAGE_KEY,
  expiredQuickTabs,
  isQuickProfile,
  isQuickTab,
  quickGroupId,
  quickProfile,
  quickTabSource,
  quickTabStore,
} from '../utils/quickTabs';
import type { IApp } from '../types';
import { windowWorkspace } from '../utils/windowWorkspace';

jest.mock('../utils/groupAccess', () => ({
  lockedGroup: jest.fn(() => false),
  protectedGroup: jest.fn(() => false),
  assertGroupChanges: jest.fn(),
}));

const saved = (): IApp[] =>
  JSON.parse(localStorage.getItem(STORAGE_KEY.USER_APPS) || '[]');
const tab = (id: string, patch: Partial<IApp> = {}): IApp => ({
  id,
  name: id,
  url: `https://example.com/${id}`,
  icon: '',
  sessionId: 'work',
  spaceId: 'default',
  ...patch,
});
const quick = (id: string, patch: Partial<IApp> = {}) =>
  tab(id, { sessionId: quickGroupId('default'), ...patch });

beforeEach(() => {
  (window as any).electron = { ipcRenderer: { sendMessage: jest.fn() } };
  localStorage.clear();
  quickTabStore.clear();
});

const quickStored = (): IApp[] =>
  JSON.parse(localStorage.getItem(QUICK_TABS_STORAGE_KEY) || '[]');

test('quick tabs are kept in their own list, apart from the synced groups', () => {
  AppManager.add(tab('saved'));
  AppManager.add(quick('search'));
  expect(AppManager.getAll().map((item) => item.id)).toEqual(['saved', 'search']);
  expect(saved().map((item) => item.id)).toEqual(['saved']);
  expect(quickStored().map((item) => item.id)).toEqual(['search']);
  const [stored] = AppManager.getAll().filter(isQuickTab);
  expect(stored).toMatchObject({
    sessionProfileId: quickProfile('default'),
    sessionName: 'Quick tabs',
    archived: false,
  });
  // One lasting login per space, like a group: kept after quitting, never wiped on close.
  expect(isQuickProfile(stored.sessionProfileId)).toBe(false);
  expect(isDisposableProfile(stored.sessionProfileId!)).toBe(false);
  expect(profilePartition(stored.sessionProfileId!)).toBe('persist:kudiumbrowser-quick-default');

  // Editing the whole list keeps the split.
  AppManager.set(
    AppManager.getAll().map((item) => ({ ...item, customName: 'Edited' }))
  );
  expect(saved().map((item) => item.id)).toEqual(['saved']);
  expect(AppManager.getAll().find((item) => item.id === 'search')?.customName).toBe('Edited');
});

test('closing a quick tab removes it instead of archiving it', () => {
  AppManager.add(tab('saved'));
  AppManager.add(quick('search'));
  AppManager.set(
    AppManager.getAll().map((item) => (item.id === 'search' ? { ...item, archived: true } : item))
  );
  expect(AppManager.getAll().map((item) => item.id)).toEqual(['saved']);
  AppManager.add(quick('again'));
  AppManager.removeDeleted(['again']);
  expect(AppManager.getAll().map((item) => item.id)).toEqual(['saved']);
  expect(saved().map((item) => item.id)).toEqual(['saved']);
});

test('synced lists replace saved tabs without touching quick tabs', () => {
  AppManager.add(tab('saved'));
  AppManager.add(quick('search'));
  AppManager.set([tab('remote')], { shared: true });
  expect(AppManager.getAll().map((item) => item.id)).toEqual(['remote', 'search']);
  expect(saved().map((item) => item.id)).toEqual(['remote']);
});

test('moving a quick tab into a group saves it as an ordinary tab', () => {
  AppManager.add(quick('search'));
  AppManager.set(
    AppManager.getAll().map((item) => ({ ...item, sessionId: 'work', sessionProfileId: undefined }))
  );
  expect(saved().map((item) => item.id)).toEqual(['search']);
  expect(AppManager.getAll().filter(isQuickTab)).toEqual([]);
});

test('quick tabs never appear as a group, and each space keeps its own', () => {
  AppManager.add(tab('saved'));
  AppManager.add(quick('search'));
  AppManager.add(quick('other', { sessionId: quickGroupId('travel'), spaceId: 'travel' }));
  expect(tabGroups(AppManager.getAll(), 'default').map((item) => item.id)).toEqual(['saved']);
  const profiles = AppManager.getAll().filter(isQuickTab).map((item) => item.sessionProfileId);
  expect(new Set(profiles).size).toBe(2);
  expect(quickTabSource('travel')).toMatchObject({
    sessionId: quickGroupId('travel'),
    sessionProfileId: quickProfile('travel'),
  });
});

test(`each space keeps at most ${QUICK_TAB_LIMIT} quick tabs, closing the least recently used`, () => {
  const tabs = Array.from({ length: QUICK_TAB_LIMIT + 2 }, (_, index) =>
    quick(`q${index}`, { quickTabUsedAt: 1000 + index })
  );
  quickTabStore.replace(tabs);
  expect(quickTabStore.all().map((item) => item.id)).toEqual(
    tabs.slice(2).map((item) => item.id)
  );
});

test('quick tabs close after the chosen time unused, except tabs on screen', () => {
  const now = 10 * 24 * 60 * 60 * 1000;
  const hour = 60 * 60 * 1000;
  const tabs = [
    quick('old', { quickTabUsedAt: now - 13 * hour }),
    quick('recent', { quickTabUsedAt: now - hour / 2 }),
    quick('shown', { quickTabUsedAt: now - 30 * hour }),
    tab('saved'),
  ];
  const shown = new Set(['shown']);
  const ids = (choice: Parameters<typeof expiredQuickTabs>[1]) =>
    expiredQuickTabs(tabs, choice, shown, now).map((item) => item.id);
  expect(ids('12h')).toEqual(['old']);
  expect(ids('1h')).toEqual(['old']);
  expect(ids('1d')).toEqual([]);
  expect(ids('1w')).toEqual([]);
  expect(ids('never')).toEqual([]);
  const custom = (minutes: number) =>
    expiredQuickTabs(tabs, 'custom', shown, now, minutes).map((item) => item.id);
  expect(custom(20)).toEqual(['old', 'recent']);
  expect(custom(14 * 60)).toEqual([]);
});

test('quick tabs come back after a restart with the same login', () => {
  AppManager.add(quick('search', { quickTabUsedAt: 5 }));
  quickTabStore.touch('search', 99);
  const raw = localStorage.getItem(QUICK_TABS_STORAGE_KEY)!;
  // A fresh window load reads the same list from storage.
  localStorage.setItem(QUICK_TABS_STORAGE_KEY, `${raw} `);
  expect(quickTabStore.all()).toEqual([
    expect.objectContaining({ id: 'search', quickTabUsedAt: 99, sessionProfileId: 'quick-default' }),
  ]);
  localStorage.setItem(QUICK_TABS_STORAGE_KEY, '{broken');
  expect(quickTabStore.all()).toEqual([]);
});

test('private windows keep quick tabs and their login in memory', () => {
  windowWorkspace.update({ private: true, kind: 'all', pendingTabs: [], reservedIds: [] } as any);
  try {
    AppManager.add(quick('secret'));
    expect(localStorage.getItem(QUICK_TABS_STORAGE_KEY)).toBeNull();
    const [stored] = AppManager.getAll().filter(isQuickTab);
    expect(stored.id).toBe('secret');
    expect(isQuickProfile(stored.sessionProfileId)).toBe(true);
    expect(isDisposableProfile(stored.sessionProfileId!)).toBe(true);
  } finally {
    quickTabStore.clear();
    windowWorkspace.update(undefined as any);
  }
});

test('keeping a quick tab in a new group names the group after the page', () => {
  const { moveTab } = jest.requireActual('../utils/tabMoves');
  const [moved] = moveTab([quick('search', { name: 'Flights to Lisbon' })], 'search', 'https://example.com/flights');
  expect(isQuickTab(moved)).toBe(false);
  expect(moved).toMatchObject({ sessionName: 'Flights to Lisbon', sessionProfileId: undefined, url: 'https://example.com/flights' });
  expect(moved.quickTabUsedAt).toBeUndefined();
});
