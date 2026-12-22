import { IApp } from '../types';
import { groupKey, compareGroupTabs } from './groups';

/** New child tabs sit beside their opener. List order only breaks ties. */
export function lastArchivedTab(apps: IApp[], spaceId: string) {
  let latest: IApp | undefined;
  for (const tab of apps) {
    if (!tab.archived || (tab.spaceId || 'default') !== spaceId) continue;
    if (!latest || (tab.archivedAt ?? 0) >= (latest.archivedAt ?? 0)) latest = tab;
  }
  return latest;
}

/** MRU stays within the active space; saved display order is only a fallback. */
export function nextTabAfterRemoval(
  apps: IApp[],
  removed: IApp | undefined,
  recentIds: string[],
  spaceId: string,
  available: (tab: IApp) => boolean,
) {
  const eligible = (tab: IApp) => tab.id !== removed?.id && !tab.archived && available(tab);
  const inSpace = (tab: IApp) => (tab.spaceId || 'default') === spaceId;
  const byId = new Map(apps.map(tab => [tab.id, tab]));
  for (const id of recentIds) {
    const tab = byId.get(id);
    if (tab && inSpace(tab) && eligible(tab)) return tab;
  }
  if (removed) {
    // Keep the source's position/group even when it was permanently removed.
    const ordered = apps.some(tab => tab.id === removed.id) ? apps : [...apps, removed];
    const neighbor = nextGroupTab(ordered.map(tab => ({
      ...tab, archived: !eligible(tab) || (!inSpace(tab) && !tab.favorite),
    })), removed.id);
    if (neighbor) return byId.get(neighbor.id);
  }
  return apps.find(tab => inSpace(tab) && !tab.favorite && eligible(tab)) ||
    apps.find(tab => tab.favorite && eligible(tab));
}

export function nextGroupTab(apps: IApp[], closedId: string | undefined) {
  const closed = apps.find((tab) => tab.id === closedId);
  if (!closed) return undefined;
  const group = apps
    .filter(
      (tab) =>
        groupKey(tab) === groupKey(closed) &&
        (tab.spaceId || 'default') === (closed.spaceId || 'default')
    )
    .sort(compareGroupTabs);
  const index = group.findIndex((tab) => tab.id === closedId);
  return (
    group.slice(index + 1).find((tab) => !tab.archived) ||
    group
      .slice(0, index)
      .reverse()
      .find((tab) => !tab.archived)
  );
}

export function insertTabAfter(apps: IApp[], sourceId: string, tab: IApp) {
  const next = [...apps];
  const index = next.findIndex((item) => item.id === sourceId);
  next.splice(index < 0 ? next.length : index + 1, 0, tab);
  return next.map((item, position) => ({ ...item, position: position + 1 }));
}
