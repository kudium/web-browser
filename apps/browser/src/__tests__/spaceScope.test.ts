import { resolveSpaceScope, EMPTY_SPACE_SCOPE } from '../utils/spaceScope';
import { filterSpaceGroups } from '../utils/spaceGroupSearch';
import { tabGroups } from '../utils/groups';
import type { IApp } from '../types';

const groups = [
  {
    id: 'one',
    sessionId: 'research',
    name: 'Docs',
    folderId: 'work',
    pinned: false,
  },
  { id: 'two', sessionId: 'inbox', name: 'Inbox', folderId: 'work' },
  { id: 'three', sessionId: 'shop', name: 'Shopping', folderId: 'personal' },
  { id: 'four', sessionId: 'loose', name: 'Notes' },
] as IApp[];
const collections = [
  { id: 'work', name: 'Work' },
  { id: 'personal', name: 'Personal' },
];

test('unions group and live collection selections, preserving order and original tab data', () => {
  const before = JSON.stringify(groups);
  const result = resolveSpaceScope(
    { groupIds: ['research', 'loose'], collectionIds: ['work'] },
    groups,
    collections,
  );
  expect(result.groups.map((group) => group.id)).toEqual([
    'one',
    'two',
    'four',
  ]);
  expect(result.collections).toEqual([collections[0]]);
  expect(JSON.stringify(groups)).toBe(before);
  expect(result.groups[0]).toBe(groups[0]);
  expect(result.groups[0].pinned).toBe(false);
  const added = {
    id: 'new',
    sessionId: 'new',
    name: 'New',
    folderId: 'work',
  } as IApp;
  expect(
    resolveSpaceScope(result.scope, [...groups, added], collections).groups,
  ).toContain(added);
});

test('cleans stale targets and exits when the last group or collection disappears', () => {
  expect(
    resolveSpaceScope(
      { groupIds: ['missing'], collectionIds: ['deleted'] },
      groups,
      collections,
    ).active,
  ).toBe(false);
  const result = resolveSpaceScope(
    { groupIds: ['research', 'missing'], collectionIds: [] },
    groups.slice(1),
    collections,
  );
  expect(result.scope).toEqual(EMPTY_SPACE_SCOPE);
  expect(result.groups).toEqual(groups.slice(1));
  // An empty existing collection remains reachable for adding a new group.
  expect(
    resolveSpaceScope(
      { groupIds: [], collectionIds: ['work'] },
      [],
      collections,
    ).active,
  ).toBe(true);
});

test('uses space-local live groups and excludes favorites, archives and other spaces', () => {
  const source = [
    ...groups,
    { ...groups[0], id: 'favorite', sessionId: 'fav', favorite: true },
    { ...groups[0], id: 'archived', sessionId: 'old', archived: true },
    { ...groups[0], id: 'foreign', sessionId: 'foreign', spaceId: 'other' },
  ];
  const result = resolveSpaceScope(
    { groupIds: [], collectionIds: ['work'] },
    tabGroups(source, 'default'),
    collections,
  );
  expect(result.groups.map((group) => group.id)).toEqual(['one', 'two']);
});

test('search stays within scope; clearing the query retains scope and show all restores groups', () => {
  const scoped = resolveSpaceScope(
    { groupIds: ['research'], collectionIds: [] },
    groups,
    collections,
  );
  expect(filterSpaceGroups(scoped.groups, collections, 'Shopping')).toEqual([]);
  expect(filterSpaceGroups(scoped.groups, collections, '')).toEqual([
    groups[0],
  ]);
  expect(resolveSpaceScope(EMPTY_SPACE_SCOPE, groups, collections).groups).toBe(
    groups,
  );
});

test('resolves 20,000 groups and collection membership without duplicating selected groups', () => {
  const many = Array.from({ length: 20000 }, (_, index) => ({
    id: String(index),
    sessionId: String(index),
    name: 'Tab',
    folderId: `c${index % 1000}`,
  })) as IApp[];
  const folders = Array.from({ length: 1000 }, (_, index) => ({
    id: `c${index}`,
  }));
  const result = resolveSpaceScope(
    { groupIds: ['0', '1'], collectionIds: ['c0'] },
    many,
    folders,
  );
  expect(result.groups).toHaveLength(21);
  expect(result.collections).toEqual([{ id: 'c0' }, { id: 'c1' }]);
});
