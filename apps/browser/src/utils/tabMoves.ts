import { IApp } from '../types';
import { isQuickTab } from './quickTabs';
import { groupKey, newGroupName } from './groups';

export type SidebarSection = 'favorites' | 'pinned' | 'regular';

export function moveGroupToSection(
  apps: IApp[],
  sourceId: string,
  section: SidebarSection,
  spaceId: string
): IApp[] {
  const source = apps.find((item) => item.id === sourceId);
  if (!source) return apps;
  return apps.map((item) =>
    groupKey(item) === groupKey(source) &&
    (item.spaceId || 'default') === (source.spaceId || 'default')
      ? {
          ...item,
          favorite: section === 'favorites',
          favoriteOrder: section === 'favorites' ? item.favoriteOrder : undefined,
          pinned: section !== 'regular',
          spaceId,
          folderId: undefined,
          sessionMode: 'separate',
        }
      : item
  );
}

export function reorderTabs(
  apps: IApp[],
  sourceId: string,
  targetId: string,
  groups = false,
  placement: 'before' | 'after' = 'before'
): IApp[] {
  const source = apps.find((item) => item.id === sourceId);
  const target = apps.find((item) => item.id === targetId);
  if (!source || !target || sourceId === targetId) return apps;
  const moving = apps.filter((item) =>
    groups
      ? groupKey(item) === groupKey(source) &&
        (item.spaceId || 'default') === (source.spaceId || 'default')
      : item.id === sourceId
  );
  if (moving.includes(target)) return apps;
  const rest = apps.filter((item) => !moving.includes(item));
  let index = rest.findIndex((item) => item.id === targetId);
  if (placement === 'after') {
    index += 1;
    // Keep adjacent members together without jumping over interleaved groups.
    while (groups && index < rest.length &&
      groupKey(rest[index]) === groupKey(target) &&
      (rest[index].spaceId || 'default') === (target.spaceId || 'default'))
      index += 1;
  }
  rest.splice(index, 0, ...moving);
  return rest.map((item, position) => ({ ...item, position: position + 1 }));
}

/**
 * Group-wide settings a tab must take from the group it joins. A group is
 * AI-trusted when any of its tabs is, so keeping the old value would leak it.
 */
const joinedGroupSettings = (target: IApp): Partial<IApp> => ({
  protectionGroupId: target.protectionGroupId,
  sessionSlug: target.sessionSlug,
  sessionChromeColor: target.sessionChromeColor,
  sessionChromeCollapsed: target.sessionChromeCollapsed,
  sessionChromeUngrouped: target.sessionChromeUngrouped,
  collectionName: target.collectionName,
  sessionFocusColor: target.sessionFocusColor,
  aiTrusted: target.aiTrusted,
  aiTier: target.aiTier,
});

export function moveTab(
  apps: IApp[],
  sourceId: string,
  url: string,
  target?: IApp,
  spaceId?: string
): IApp[] {
  const source = apps.find((item) => item.id === sourceId);
  if (!source) return apps;
  return apps.map((item) =>
    item.id === sourceId
      ? {
          ...item,
          url,
          sessionId: target ? target.sessionId : crypto.randomUUID(),
          sessionProfileId: target?.sessionProfileId,
          groupDisplay: target?.groupDisplay || 'folder',
          sessionMode: target?.sessionMode || 'separate',
          sessionName: target
            ? target.sessionName || target.name
            : isQuickTab(item)
              ? newGroupName(apps.filter((tab) => tab.id !== sourceId), item.customName || item.name)
              : newGroupName(
                  apps,
                  item.sessionName || item.name,
                  item.sessionNameCustom
                ),
          sessionNameCustom: target ? target.sessionNameCustom : false,
          quickTabUsedAt: undefined,
          sessionNameGenerated: target ? target.sessionNameGenerated : true,
          spaceId: target ? target.spaceId : spaceId || item.spaceId,
          folderId: target?.folderId,
          sessionIconEmoji: target?.sessionIconEmoji,
          sessionIconImage: target?.sessionIconImage,
          sessionHomeURL: target?.sessionHomeURL,
          browserEmail: target?.browserEmail,
          browserEmails: target?.browserEmails,
          favorite: target?.favorite || false,
          pinned: target ? target.pinned : true,
          // Being kept on the old group's main list says nothing about this one.
          parentTabId: item.parentTabId === null ? undefined : item.parentTabId,
          ...(target ? joinedGroupSettings(target) : { aiTrusted: undefined }),
        }
      : item
  );
}

/** Add a detached copy to an existing group after its last open tab. */
export function copyTabToGroup(
  apps: IApp[],
  sourceId: string,
  url: string,
  targetId: string,
  copyId: string = crypto.randomUUID(),
): IApp[] {
  const source = apps.find(tab => tab.id === sourceId && !tab.archived);
  const target = apps.find(tab => tab.id === targetId && !tab.archived);
  if (!source || !target || apps.some(tab => tab.id === copyId)) return apps;
  const moved = moveTab([source], sourceId, url, target)[0];
  const copy: IApp = {
    ...moved,
    id: copyId,
    tabFavorite: false,
    tabFavoriteOrder: undefined,
    favoriteOrder: undefined,
    position: undefined,
    parentTabId: undefined,
    openerTabId: undefined,
    tabLinksCollapsed: undefined,
    restorationId: undefined,
    extensionInstallTarget: undefined,
    tags: source.tags ? [...source.tags] : undefined,
  };
  const members = apps.filter(tab => !tab.archived &&
    groupKey(tab) === groupKey(target) &&
    (tab.spaceId || 'default') === (target.spaceId || 'default'));
  const last = apps.indexOf(members[members.length - 1]);
  return [...apps.slice(0, last + 1), copy, ...apps.slice(last + 1)];
}

/** Duplicate open tabs without sharing the original group's login session. */
export function duplicateGroup(apps: IApp[], sourceId: string): IApp[] {
  const source = apps.find((tab) => tab.id === sourceId && !tab.archived);
  if (!source) return apps;
  const members = apps.filter(
    (tab) =>
      !tab.archived &&
      groupKey(tab) === groupKey(source) &&
      (tab.spaceId || 'default') === (source.spaceId || 'default'),
  );
  const sessionId = crypto.randomUUID();
  const named = members.find((tab) => tab.sessionName) || source;
  const sessionName = newGroupName(
    apps,
    named.sessionName || named.name,
    named.sessionNameCustom,
  );
  const ids = new Map(members.map((tab) => [tab.id, crypto.randomUUID()]));
  const copies = members.map((tab): IApp => ({
    ...tab,
    id: ids.get(tab.id)!,
    tabFavorite: false,
    tabFavoriteOrder: undefined,
    favoriteOrder: undefined,
    sessionId,
    sessionName,
    sessionProfileId: undefined,
    browserEmail: undefined,
    browserEmails: undefined,
    protectionGroupId: undefined,
    aiTrusted: undefined,
    extensionInstallTarget: undefined,
    restorationId: undefined,
    sessionSlug: undefined,
    sessionMode: 'separate',
    sessionNameCustom: false,
    sessionNameGenerated: true,
    openerTabId: tab.openerTabId ? ids.get(tab.openerTabId) : undefined,
    parentTabId: tab.parentTabId === null ? null : (tab.parentTabId || tab.openerTabId) ? ids.get((tab.parentTabId || tab.openerTabId)!) : undefined,
    archived: false,
    archivedAt: undefined,
    tags: tab.tags ? [...tab.tags] : undefined,
  }));
  const last = apps.indexOf(members[members.length - 1]);
  return [...apps.slice(0, last + 1), ...copies, ...apps.slice(last + 1)].map(
    (tab, index) => ({ ...tab, position: index + 1 }),
  );
}
