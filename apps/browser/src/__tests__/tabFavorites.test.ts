import { AppManager } from '../utils/AppManager';
import { setTabFavorite, singleFavoriteTabs, orderedFavoriteItems, reorderFavorites } from '../utils/tabFavorites';
import { copyTabToGroup, duplicateGroup, moveGroupToSection, moveTab } from '../utils/tabMoves';
import { newPageTab } from '../utils/tabMetadata';
import type { IApp } from '../types';

jest.mock('../utils/EventBus', () => ({ eventBus: { dispatch: jest.fn() } }));
const tabs: IApp[] = ['one', 'two'].map(id => ({ id, name: id, icon: '',
  url: 'https://studio.example/'+id, sessionId: 'studio', sessionProfileId: 'login',
  spaceId: 'default', folderId: 'collection', sessionMode: 'collection' }));

test('favorites one existing tab, preserving its group, login, collection and neighbors through storage', () => {
  const next = setTabFavorite(tabs, 'two', true);
  expect(next).toEqual([tabs[0], { ...tabs[1], tabFavorite: true }]);
  AppManager.set(tabs);
  const original = AppManager.getAll();
  AppManager.set(setTabFavorite(original, 'two', true));
  const saved = AppManager.getAll();
  expect(saved.find(tab => tab.id === 'two')).toEqual({ ...original[1], tabFavorite: true });
  expect(singleFavoriteTabs(saved).map(tab => tab.id)).toEqual(['two']);
  expect(singleFavoriteTabs(setTabFavorite(saved, 'two', false))).toEqual([]);
});

test('multiple shortcuts stay distinct and accessible when their whole group is favorited', () => {
  const singles = tabs.map(tab => ({ ...tab, tabFavorite: true }));
  expect(singleFavoriteTabs(singles).map(tab => tab.id)).toEqual(['one', 'two']);
  const grouped = moveGroupToSection(singles, 'one', 'favorites', 'default');
  expect(singleFavoriteTabs(grouped)).toHaveLength(2);
  expect(singleFavoriteTabs(moveGroupToSection(grouped, 'one', 'pinned', 'default'))).toHaveLength(2);
  expect(singleFavoriteTabs([...grouped, { ...singles[0], id: 'foreign', spaceId: 'other' }])).toHaveLength(3);
  expect(singleFavoriteTabs([{ ...singles[0], archived: true }])).toEqual([]);
  expect(setTabFavorite([{ ...tabs[0], archived: true }], 'one', true)[0].tabFavorite).toBeUndefined();
});

test('a shortcut follows the same tab on moves, while copies and new pages receive no shortcut', () => {
  const source = { ...tabs[0], tabFavorite: true };
  const target = { ...tabs[1], id: 'target', sessionId: 'other' };
  expect(moveTab([source, target], source.id, source.url, target)[0].tabFavorite).toBe(true);
  expect(copyTabToGroup([source,target],source.id,source.url,target.id,'copy').find(tab=>tab.id==='copy')?.tabFavorite).toBe(false);
  expect(duplicateGroup([source],source.id).filter(tab=>tab.id!==source.id).every(tab=>!tab.tabFavorite)).toBe(true);
  expect(newPageTab(source, 'https://studio.example/new', 'new').tabFavorite).toBe(false);
});

test('mixed favorites reorder without moving tabs or changing login sessions, and survive storage', () => {
  const original = [...tabs.map(tab => ({ ...tab, favorite: true, tabFavorite: true })),
    { ...tabs[0], id: 'other', sessionId: 'other', favorite: true }];
  expect(orderedFavoriteItems(original).map(item => item.key)).toEqual(['group:studio', 'group:other', 'tab:one', 'tab:two']);
  const next = reorderFavorites(original, 'tab:two', 'group:studio', false);
  AppManager.set(next);
  const saved = AppManager.getAll();
  expect(orderedFavoriteItems(saved).map(item => item.key)).toEqual(['tab:two', 'group:studio', 'group:other', 'tab:one']);
  expect(saved[0].favoriteOrder).toBe(saved[1].favoriteOrder);
  expect(next.map(({ favoriteOrder, tabFavoriteOrder, ...tab }) => tab)).toEqual(original);
  expect(reorderFavorites(saved, 'group:studio', 'tab:one', true).map(tab => tab.id)).toEqual(saved.map(tab => tab.id));
  expect(orderedFavoriteItems(reorderFavorites(saved, 'group:studio', 'tab:one', true)).map(item => item.key))
    .toEqual(['tab:two', 'group:other', 'tab:one', 'group:studio']);
});

test('stale or same-item drops are no-ops and removing a shortcut clears its old rank', () => {
  const original = tabs.map(tab => ({ ...tab, tabFavorite: true, tabFavoriteOrder: 1 }));
  expect(reorderFavorites(original, 'tab:missing', 'tab:one', false)).toBe(original);
  expect(reorderFavorites(original, 'tab:one', 'tab:missing', false)).toBe(original);
  expect(reorderFavorites(original, 'tab:one', 'tab:one', false)).toBe(original);
  const removed = setTabFavorite(original, 'one', false);
  expect(removed[0].tabFavoriteOrder).toBeUndefined();
  expect(orderedFavoriteItems(setTabFavorite(removed, 'one', true)).map(item => item.key)).toEqual(['tab:two', 'tab:one']);
});
