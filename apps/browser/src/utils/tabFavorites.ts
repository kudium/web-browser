import type { IApp } from '../types';
import { groupKey } from './groups';

export type FavoriteItem = { key: string; kind: 'group' | 'tab'; tab: IApp };
export const favoriteKey = (tab: IApp, kind: FavoriteItem['kind']) =>
  `${kind}:${kind === 'group' ? groupKey(tab) : tab.id}`;

/** One ordering for group shortcuts and individual tabs, independent of tab order. */
export function orderedFavoriteItems(tabs: IApp[]): FavoriteItem[] {
  const groups = new Set<string>();
  const items: FavoriteItem[] = [];
  for (const tab of tabs) {
    if (tab.archived || !tab.favorite || groups.has(groupKey(tab))) continue;
    groups.add(groupKey(tab));
    items.push({ key: favoriteKey(tab, 'group'), kind: 'group', tab });
  }
  for (const tab of singleFavoriteTabs(tabs))
    items.push({ key: favoriteKey(tab, 'tab'), kind: 'tab', tab });
  return items.sort((a, b) => {
    const rank = (item: FavoriteItem) => {
      const value = item.kind === 'group' ? item.tab.favoriteOrder : item.tab.tabFavoriteOrder;
      return Number.isSafeInteger(value) && value! >= 0 ? value! : Number.MAX_SAFE_INTEGER;
    };
    return rank(a) - rank(b);
  });
}

export function reorderFavorites(tabs: IApp[], source: string, target: string, after: boolean): IApp[] {
  const items = orderedFavoriteItems(tabs);
  const from = items.findIndex(item => item.key === source);
  if (from < 0 || source === target || !items.some(item => item.key === target)) return tabs;
  const [moving] = items.splice(from, 1);
  const to = items.findIndex(item => item.key === target);
  items.splice(to + (after ? 1 : 0), 0, moving);
  const ranks = new Map(items.map((item, index) => [item.key, index]));
  return tabs.map(tab => {
    if (tab.archived) return tab;
    const groupRank = tab.favorite ? ranks.get(favoriteKey(tab, 'group')) : undefined;
    const tabRank = tab.tabFavorite ? ranks.get(favoriteKey(tab, 'tab')) : undefined;
    return groupRank === undefined && tabRank === undefined ? tab : {
      ...tab,
      ...(groupRank === undefined ? {} : { favoriteOrder: groupRank }),
      ...(tabRank === undefined ? {} : { tabFavoriteOrder: tabRank }),
    };
  });
}
/** Individual shortcuts open a specific tab, including inside favorite groups. */
export function singleFavoriteTabs(tabs: IApp[]): IApp[] {
  return tabs.filter(tab => tab.tabFavorite === true && !tab.archived);
}

export function setTabFavorite(tabs: IApp[], id: string, favorite: boolean): IApp[] {
  return tabs.map(tab => tab.id === id && !tab.archived
    ? { ...tab, tabFavorite: favorite, ...(!favorite ? { tabFavoriteOrder: undefined } : {}) } : tab);
}
