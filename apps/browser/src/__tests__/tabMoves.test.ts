import { copyTabToGroup, duplicateGroup } from '../utils/tabMoves';
import { moveTab, reorderTabs, moveGroupToSection } from '../utils/tabMoves';
import { IApp } from '../types';

const tabs: IApp[] = [
  {
    id: 'a',
    name: 'Home',
    url: 'https://example.com',
    icon: '',
    sessionId: 'account-a',
    sessionName: 'Personal',
    spaceId: 'default',
  },
  {
    id: 'b',
    name: 'Inbox',
    url: 'https://example.com/inbox',
    icon: '',
    sessionId: 'account-a',
    spaceId: 'default',
  },
  {
    id: 'c',
    name: 'Work',
    url: 'https://example.com/work',
    icon: '',
    sessionId: 'account-c',
    sessionName: 'Work',
    spaceId: 'default',
  },
];
it('reorders a page or whole group without changing cookie partitions', () => {
  expect(reorderTabs(tabs, 'b', 'a').map((item) => item.id)).toEqual([
    'b',
    'a',
    'c',
  ]);
  expect(reorderTabs(tabs, 'c', 'a', true).map((item) => item.id)).toEqual([
    'c',
    'a',
    'b',
  ]);
  expect(reorderTabs(tabs, 'a', 'b', true)).toBe(tabs);
});
it('places pages and whole groups after the indicated target', () => {
  const ids = (items: IApp[]) => items.map(item => item.id);
  expect(ids(reorderTabs(tabs, 'a', 'b', false, 'after'))).toEqual(['b', 'a', 'c']);
  expect(ids(reorderTabs(tabs, 'a', 'c', true, 'after'))).toEqual(['c', 'a', 'b']);
  expect(ids(reorderTabs(tabs, 'c', 'a', true, 'after'))).toEqual(['a', 'b', 'c']);
  expect(reorderTabs(tabs, 'a', 'b', true, 'after')).toBe(tabs);
});
it('detaches a page into a fresh partition while preserving the other pages', () => {
  const next = moveTab(tabs, 'b', 'https://example.com/messages');
  expect(next[1].sessionId).not.toBe(tabs[1].sessionId);
  expect(next[1].url).toBe('https://example.com/messages');
  expect(next[1].pinned).toBe(true);
  expect(next[0]).toBe(tabs[0]);
});
it('moves a page into another group across websites', () => {
  expect(moveTab(tabs, 'b', tabs[1].url, tabs[2])[1]).toEqual(
    expect.objectContaining({
      sessionId: 'account-c',
      sessionName: 'Work',
      pinned: undefined,
    })
  );
  expect(moveTab(tabs, 'b', 'https://other.com', tabs[2])[1]).toEqual(
    expect.objectContaining({
      sessionId: 'account-c',
      url: 'https://other.com',
    })
  );
  expect(tabs[1].sessionId).toBe('account-a');
});

it('copies a tab into the destination session and leaves existing tabs intact', () => {
  const source = {
    ...tabs[1], customName: 'Messages', parentTabId: 'a', openerTabId: 'a',
    sessionSlug: 'personal', aiTrusted: true, aiTier: 'control' as const,
    protectionGroupId: 'source-lock', restorationId: 'restore',
    extensionInstallTarget: 'install', tags: ['mail'], tabPinned: true,
  };
  const target = {
    ...tabs[2], sessionProfileId: 'work-login', sessionSlug: 'work-2',
    spaceId: 'work-space', folderId: 'projects', sessionFocusColor: 'blue',
    sessionChromeColor: 'green',
  };
  const destinationChild = { ...target, id: 'd', parentTabId: 'c' };
  const apps = [tabs[0], source, target, destinationChild, { ...tabs[0], id: 'last' }];
  const next = copyTabToGroup(apps, source.id, 'https://example.com/messages', target.id);
  const copy = next.find(tab => !apps.some(original => original.id === tab.id))!;
  expect(next.map(tab => tab.id)).toEqual(['a', 'b', 'c', 'd', copy.id, 'last']);
  expect(next.filter(tab => tab.id !== copy.id)).toEqual(apps);
  expect(next[1]).toBe(source);
  expect(copy).toMatchObject({
    sessionId: target.sessionId, sessionProfileId: 'work-login', sessionSlug: 'work-2',
    sessionName: 'Work', spaceId: 'work-space', folderId: 'projects',
    sessionFocusColor: 'blue', sessionChromeColor: 'green',
    url: 'https://example.com/messages', customName: 'Messages',
    tabPinned: true, tags: ['mail'],
  });
  for (const key of ['parentTabId', 'openerTabId', 'protectionGroupId', 'restorationId', 'extensionInstallTarget', 'aiTrusted', 'aiTier'] as const) {
    expect(copy[key]).toBeUndefined();
  }
  expect(copy.tags).not.toBe(source.tags);
});

it('does not copy missing or archived tabs or destinations', () => {
  const apps = [...tabs, { ...tabs[0], id: 'closed', archived: true }];
  expect(copyTabToGroup(apps, 'missing', tabs[0].url, 'c')).toBe(apps);
  expect(copyTabToGroup(apps, 'closed', tabs[0].url, 'c')).toBe(apps);
  expect(copyTabToGroup(apps, 'b', tabs[0].url, 'closed')).toBe(apps);
  expect(copyTabToGroup(apps, 'b', tabs[0].url, 'missing')).toBe(apps);
  expect(copyTabToGroup(apps, 'b', tabs[0].url, 'c', 'a')).toBe(apps);
});

test('moves a group between favorites, pinned and regular without changing its login partition', () => {
  let moved = moveGroupToSection(tabs, 'a', 'favorites', 'default');
  expect(
    moved
      .filter((item) => item.sessionId === 'account-a')
      .every((item) => item.favorite && item.pinned)
  ).toBe(true);
  moved = moveGroupToSection(moved, 'a', 'regular', 'default');
  expect(
    moved
      .filter((item) => item.sessionId === 'account-a')
      .every((item) => !item.favorite && !item.pinned && !item.folderId)
  ).toBe(true);
  moved = moveGroupToSection(moved, 'a', 'pinned', 'default');
  expect(
    moved
      .filter((item) => item.sessionId === 'account-a')
      .every((item) => !item.favorite && item.pinned)
  ).toBe(true);
  expect(moved.map((item) => [item.id, item.sessionId, item.url])).toEqual(
    tabs.map((item) => [item.id, item.sessionId, item.url])
  );
  expect(moved.find((item) => item.id === 'c')).toEqual(
    tabs.find((item) => item.id === 'c')
  );
});

it('copies open group tabs with fresh sessions and remapped opener identities', () => {
  const source = [
    {
      ...tabs[0],
      sessionProfileId: 'shared',
      sessionSlug: 'personal',
      protectionGroupId: 'protected',
      aiTrusted: true,
    },
    { ...tabs[1], openerTabId: 'a', parentTabId: 'a', customName: 'Messages', tabPinned: true },
    tabs[2],
    { ...tabs[0], id: 'archived', archived: true },
    { ...tabs[0], id: 'other-space', spaceId: 'other' },
  ];
  const result = duplicateGroup(source, 'b');
  const copies = result.filter(
    (tab) => !source.some((original) => original.id === tab.id),
  );
  expect(copies).toHaveLength(2);
  expect(result.map((tab) => tab.id)).toEqual([
    'a',
    'b',
    copies[0].id,
    copies[1].id,
    'c',
    'archived',
    'other-space',
  ]);
  expect(copies[0].sessionId).not.toBe('account-a');
  expect(copies[1].sessionId).toBe(copies[0].sessionId);
  expect(copies[0].sessionName).toBe('Personal · Group 2');
  expect(copies[0].sessionProfileId).toBeUndefined();
  expect(copies[0].protectionGroupId).toBeUndefined();
  expect(copies[0].aiTrusted).toBeUndefined();
  expect(copies[0].sessionSlug).toBeUndefined();
  expect(copies[1].openerTabId).toBe(copies[0].id);
  expect(copies[1].parentTabId).toBe(copies[0].id);
  expect(copies[1].customName).toBe('Messages');
  expect(copies[1].tabPinned).toBe(true);
  expect(source[0].sessionProfileId).toBe('shared');
  expect(duplicateGroup(source, 'archived')).toBe(source);
  expect(duplicateGroup(source, 'missing')).toBe(source);
});

it('gives a moved tab the destination group’s lock, AI access and identity instead of its old group’s', () => {
  const trusted = { ...tabs[1], aiTrusted: true, aiTier: 'control' as const, protectionGroupId: 'old-lock', sessionSlug: 'personal' };
  const plain = moveTab([trusted, tabs[2]], 'b', trusted.url, tabs[2])[0];
  expect(plain.aiTrusted).toBeUndefined();
  expect(plain.aiTier).toBeUndefined();
  expect(plain.protectionGroupId).toBeUndefined();
  expect(plain.sessionSlug).toBeUndefined();
  const locked = moveTab([tabs[1], tabs[2]], 'b', tabs[1].url, { ...tabs[2], protectionGroupId: 'work-lock', aiTrusted: true })[0];
  expect(locked).toMatchObject({ protectionGroupId: 'work-lock', aiTrusted: true });
});

it('starts a new group untrusted and forgets the old group’s main-list choice', () => {
  const source = { ...tabs[1], aiTrusted: true, aiTier: 'control' as const, parentTabId: null };
  const moved = moveTab([tabs[0], source], 'b', source.url)[1];
  expect(moved.aiTrusted).toBeUndefined();
  expect(moved.aiTier).toBe('control');
  expect(moved.parentTabId).toBeUndefined();
  expect(moveTab([source, tabs[2]], 'b', source.url, tabs[2])[0].parentTabId).toBeUndefined();
});
