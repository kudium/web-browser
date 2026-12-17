import { IApp } from '../types';
import { groupKey } from '../utils/groups';
import { parseTabReference, parseCollectionReference, collectionDeepLink, resolveTabReference, tabDeepLink } from './tabReferences';

/** States the next step without confirming whether the target exists. */
export const AI_SCOPE_HINT =
  'If the user named this group or tab, call set_scope with its kudium://group link or ID, then retry. Otherwise ask the user.';

export interface AIGroup {
  id: string;
  name: string;
  slug: string;
  tabs: { id: string; name: string; slug: string; url: string; icon: string }[];
}
export const aiGroupId = (tab: IApp) =>
  JSON.stringify([groupKey(tab), tab.spaceId || 'default']);
export const groupSlug = (name: string, collectionName?: string) =>
  (collectionName ? `${collectionName}-${name}` : name)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
    .replace(/-$/, '') || 'group';
const unique = (base: string, used: Set<string>) => {
  let next = base;
  let index = 2;
  while (used.has(next)) {
    const suffix = `-${index}`;
    next = `${base.slice(0, 60 - suffix.length).replace(/-$/, '')}${suffix}`;
    index += 1;
  }
  used.add(next);
  return next;
};

/**
 * Deterministic migration shared by renderer persistence and main-process
 * tools.
 */
export function assignGroupSlugs(tabs: IApp[]): IApp[] {
  const groups = new Map<string, string>();
  const used = new Set<string>();
  tabs.forEach((tab) => {
    const id = aiGroupId(tab);
    if (!groups.has(id))
      groups.set(
        id,
        unique(groupSlug(tab.sessionSlug || tab.sessionName || tab.name), used)
      );
  });
  if (tabs.every((tab) => tab.sessionSlug === groups.get(aiGroupId(tab))))
    return tabs;
  return tabs.map((tab) => ({
    ...tab,
    sessionSlug: groups.get(aiGroupId(tab)),
  }));
}

export function aiGroups(tabs: IApp[]): AIGroup[] {
  const groups = new Map<string, AIGroup>();
  assignGroupSlugs(tabs)
    .filter((tab) => !tab.archived)
    .forEach((tab) => {
      const id = aiGroupId(tab);
      if (!groups.has(id))
        groups.set(id, {
          id,
          name: tab.sessionName || tab.name,
          slug: tab.sessionSlug!,
          tabs: [],
        });
      const group = groups.get(id)!;
      const used = new Set(group.tabs.map((page) => page.slug));
      group.tabs.push({
        id: tab.id,
        name: tab.customName || tab.name,
        slug: unique(groupSlug(tab.customName || tab.name), used),
        url: tab.url,
        icon: tab.icon,
      });
    });
  return [...groups.values()];
}

/** Keep a shared collection visible in the existing scope control, without a second picker. */
export function aiScopeGroups(tabs: IApp[], scope: string | null): AIGroup[] {
  const groups = aiGroups(tabs);
  const collection = scope && parseCollectionReference(scope);
  if (!collection) return groups;
  const members = tabs.filter(tab => !tab.archived && tab.folderId === collection.collection && (tab.spaceId || 'default') === collection.space);
  return [{ id: scope!, name: members[0]?.collectionName || 'Collection', slug: '', tabs: [] }, ...groups];
}

/** Normalize an explicitly requested scope, without changing the live controller. */
export function resolveAIScope(tabs: IApp[], value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !value) throw new Error('Choose a group ID, group or collection link, or null for All groups.');
  const collection = parseCollectionReference(value);
  if (collection) {
    const scope = collectionDeepLink(collection.collection, collection.space);
    scopedAITabs(tabs, scope);
    return scope;
  }
  const groups = aiGroups(tabs);
  if (groups.some(group => group.id === value)) return value;
  const deep = parseTabReference(value);
  if (deep || value.startsWith('@')) {
    if (deep?.tab) throw new Error('Use a group link to select scope, not a tab link.');
    return resolveAIReference(tabs, value, null).groupId;
  }
  const matches = [...new Set(tabs.filter(tab => !tab.archived && groupKey(tab) === value).map(aiGroupId))];
  if (matches.length > 1) throw new Error('Group ID is ambiguous. Use its kudium://group link with space.');
  if (matches.length === 1) return matches[0];
  throw new Error('Selected group is unavailable. Use a group ID from list_groups or its kudium://group link.');
}

export function scopedAITabs(tabs: IApp[], groupId: string | null) {
  const collection = groupId && parseCollectionReference(groupId);
  if (collection) {
    const members = tabs.filter(tab => !tab.archived && tab.folderId === collection.collection && (tab.spaceId || 'default') === collection.space);
    if (!members.length) throw new Error('Collection is unavailable or has no accessible tabs.');
    return members;
  }
  if (groupId !== null && !aiGroups(tabs).some((group) => group.id === groupId))
    throw new Error('Selected group is unavailable. Choose an AI scope again.');
  return tabs.filter(
    (tab) => !tab.archived && (groupId === null || aiGroupId(tab) === groupId)
  );
}

export function resolveAIReference(
  tabs: IApp[],
  reference: string,
  groupId: string | null
) {
  const collection = parseCollectionReference(reference);
  if (collection) {
    const scope = collectionDeepLink(collection.collection, collection.space);
    const members = scopedAITabs(tabs, scope);
    const allowed = new Set(scopedAITabs(tabs, groupId).map(tab => tab.id));
    const visible = members.filter(tab => allowed.has(tab.id));
    const scopeRequired = groupId !== null && groupId !== scope;
    return { groupId: scope, tabId: undefined, collectionId: collection.collection, spaceId: collection.space,
      collectionName: visible[0]?.collectionName || null, reference: scope, deepLink: scope,
      tabCount: visible.length, groupCount: aiGroups(visible).length, scopeRequired };
  }
  const allowedTabs = scopedAITabs(tabs, groupId);
  const deep = parseTabReference(reference);
  if (deep) {
    const tab = resolveTabReference(reference, allowedTabs);
    if (!tab) {
      const source = deep.tab && deep.fallbackURL && allowedTabs.find(item => groupKey(item) === deep.group && (item.spaceId || 'default') === deep.space);
      if (!source) throw new Error(`Reference is unavailable or outside AI scope. ${AI_SCOPE_HINT}`);
      const group = aiGroups(allowedTabs).find(entry => entry.id === aiGroupId(source))!;
      return { groupId: group.id, groupName: group.name, tabCount: group.tabs.length,
        reference: `@${group.slug}`, deepLink: reference, tabId: undefined, unavailable: true,
        fallbackURL: deep.fallbackURL,
        recovery: { tool: 'new_tab', arguments: { tabId: source.id, url: deep.fallbackURL } } };
    }
    const group = aiGroups(tabs).find((entry) => entry.id === aiGroupId(tab))!;
    return { groupId: group.id, groupName: group.name, tabCount: allowedTabs.filter(item => aiGroupId(item) === group.id).length,
      reference: `@${group.slug}`, deepLink: tabDeepLink(tab, !deep.tab),
      ...(deep.tab ? { tabId: tab.id, title: tab.name, url: tab.url } : {}) };
  }
  const match = /^@?([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(reference);
  if (!match) throw new Error('Use @group or @group/page.');
  const group = aiGroups(tabs).find((entry) => entry.slug === match[1]);
  if (!group) throw new Error('Group reference not found.');
  if (!allowedTabs.some(tab => aiGroupId(tab) === group.id))
    throw new Error(
      'Reference is outside AI scope. Select All groups or its group first.'
    );
  const allowed = new Set(allowedTabs.map(tab => tab.id));
  const pages = group.tabs.filter(page => allowed.has(page.id));
  const page = match[2] && pages.find((entry) => entry.slug === match[2]);
  if (match[2] && !page) throw new Error('Page reference not found.');
  return {
    groupId: group.id,
    groupName: group.name,
    tabCount: pages.length,
    reference: `@${group.slug}`,
    ...(page ? { tabId: page.id, title: page.name, url: page.url } : {}),
  };
}

/** Recognize human references in Markdown prose, excluding literal code samples. */
export function promptAIReferences(prompt: string): string[] {
  const prose = prompt.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  return [
    ...new Set(
      [
        ...[...prose.matchAll(/kudium:\/\/(?:tab|group|collection)\/[^\s<>"`\])]+/g)].map((match) => match[0]).filter((value) => !!parseTabReference(value) || !!parseCollectionReference(value)),
        ...prose.matchAll(
          /(?:^|[\s(*_["'])@([a-z0-9-]+(?:\/[a-z0-9-]+)?)(?=$|[\s.,!?;:*_)\]"'])/g
        ),
      ].map((match) => typeof match === 'string' ? match : match[1])
    ),
  ];
}

/** Focus discovery is metadata only and never falls back to an unrelated tab. */
export function currentAITab(tabs: IApp[], groupId: string | null, focused: string | null | undefined) {
  const entry = scopedAITabs(tabs, groupId).find(tab => tab.id === focused);
  if (!entry) return null;
  const group = aiGroups(tabs).find(item => item.id === aiGroupId(entry));
  const page = group?.tabs.find(item => item.id === entry.id);
  if (!group || !page) return null;
  return {
    id: entry.id,
    title: entry.customName || entry.name,
    url: entry.url,
    groupId: group.id,
    reference: `@${group.slug}/${page.slug}`,
    deepLink: tabDeepLink(entry),
    focused: true,
  };
}
