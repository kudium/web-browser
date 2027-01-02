import { lastArchivedTab, insertTabAfter, nextGroupTab, nextTabAfterRemoval } from '../utils/tabNeighbors';
import { IApp } from '../types';

const tab = (id: string, sessionId = 'group', archived = false): IApp => ({
  id,
  sessionId,
  archived,
  name: id,
  url: 'https://example.com',
  icon: '',
});
it('selects the next tab in the closed tab’s group before another group', () => {
  const apps = [
    tab('other', 'other'),
    tab('first', 'group', true),
    tab('next'),
    tab('last'),
  ];
  expect(nextGroupTab(apps, 'first')?.id).toBe('next');
  expect(
    nextGroupTab([tab('first'), tab('last', 'group', true)], 'last')?.id
  ).toBe('first');
  expect(
    nextGroupTab(
      [tab('other', 'other'), tab('closed', 'group', true)],
      'closed'
    )
  ).toBeUndefined();
});
it('inserts a duplicate after its source and maintains saved positions', () => {
  const apps = [tab('a'), tab('b'), tab('c')];
  const result = insertTabAfter(apps, 'b', tab('copy'));
  expect(result.map((item) => item.id)).toEqual(['a', 'b', 'copy', 'c']);
  expect(result.map((item) => item.position)).toEqual([1, 2, 3, 4]);
  expect(apps).toHaveLength(3);
});

it('uses pins, then home, then regular tabs when selecting a neighbor', () => {
  const home = {
    ...tab('home'),
    url: 'https://home.example/',
    sessionHomeURL: 'https://home.example/',
    archived: true,
  };
  const pinned = { ...tab('pinned'), tabPinned: true };
  expect(nextGroupTab([pinned, home, tab('regular')], 'home')?.id).toBe(
    'regular'
  );
  expect(nextGroupTab([tab('regular'), { ...home, archived: false }, pinned], 'pinned')?.id).toBe('home');
});

it('returns to recent work before a neighboring tab, skipping unavailable and foreign entries', () => {
  const closed = { ...tab('closed'), archived: true };
  const apps = [closed, tab('neighbor'), tab('recent', 'another'),
    tab('locked', 'another'), { ...tab('foreign'), spaceId: 'other' },
    { ...tab('favorite'), spaceId: 'other', favorite: true }];
  const available = (item: IApp) => item.id !== 'locked';
  expect(nextTabAfterRemoval(apps, closed,
    ['closed', 'missing', 'foreign', 'favorite', 'locked', 'recent'], 'default', available)?.id).toBe('recent');
  expect(nextTabAfterRemoval(apps, closed,
    ['locked', 'recent'], 'default', item => !['locked', 'recent'].includes(item.id))?.id).toBe('neighbor');
});

it('uses the next then previous group tab when recent history is empty', () => {
  const closed = { ...tab('closed'), position: 2 };
  const apps = [{ ...tab('previous'), position: 1 }, closed, { ...tab('next'), position: 3 }, tab('other', 'other')];
  expect(nextTabAfterRemoval(apps, closed, [], 'default', () => true)?.id).toBe('next');
  expect(nextTabAfterRemoval(apps, closed, [], 'default', item => item.id !== 'next')?.id).toBe('previous');
  expect(nextTabAfterRemoval(apps.filter(item => item.id !== 'closed'), closed, [], 'default', () => true)?.id).toBe('next');
});

it('falls back to space tabs then favorites, and leaves no selection when everything is unavailable', () => {
  const closed = tab('closed');
  const favorite = { ...tab('favorite', 'favorite'), spaceId: 'other', favorite: true };
  const apps = [favorite, closed, tab('space', 'other'), { ...tab('foreign', 'foreign'), spaceId: 'other' }];
  expect(nextTabAfterRemoval(apps, closed, [], 'default', () => true)?.id).toBe('space');
  expect(nextTabAfterRemoval(apps, closed, [], 'default', item => item.id !== 'space')?.id).toBe('favorite');
  expect(nextTabAfterRemoval(apps, closed, [], 'default', () => false)).toBeUndefined();
});

it('reopens the latest archived child in the active space regardless of list position', () => {
  const child = { ...tab('child', 'group', true), archivedAt: 30 };
  const earlier = { ...tab('older', 'group', true), archivedAt: 10 };
  const other = { ...child, id: 'other', spaceId: 'work', archivedAt: 40 };
  expect(lastArchivedTab([child, earlier, other, tab('live')], 'default')).toBe(child);
  expect(lastArchivedTab([tab('a','group',true), tab('b','group',true)], 'default')?.id).toBe('b');
});
