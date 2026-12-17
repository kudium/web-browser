import type { IApp } from '../types';
import { groupKey } from './groups';

const normalize = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase();
const key = (tab: IApp) =>
  JSON.stringify([tab.spaceId || 'default', tab.sessionId || 'legacy']);

export function createSearchMatcher(query: string) {
  const terms = normalize(query)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return (value: string) => {
    const searchable = normalize(value);
    return terms.every((term) => searchable.includes(term));
  };
}
const matches = (value: string, query: string) => createSearchMatcher(query)(value);

/** Shared, bounded group completion for space search and the command popup. */
export function suggestSearchGroups(
  groups: IApp[],
  query: string,
  limit = 6,
): IApp[] {
  if (limit <= 0) return [];
  const term = normalize(query.replace(/^@/, '').trim());
  const terms = term.split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const ranked: [IApp[], IApp[], IApp[]] = [[], [], []];
  for (const group of groups) {
    const identity = `${group.spaceId || 'default'}:${groupKey(group)}`;
    if (group.archived || seen.has(identity)) continue;
    seen.add(identity);
    const name = normalize(group.sessionName || group.name);
    const slug = normalize(group.sessionSlug || '');
    const searchable = `${name} ${slug}`;
    if (!terms.every((item) => searchable.includes(item))) continue;
    const score =
      term && (name === term || slug === term)
        ? 0
        : name.startsWith(term) || slug.startsWith(term)
          ? 1
          : 2;
    if (ranked[score].length < limit) ranked[score].push(group);
  }
  return ranked.flat().slice(0, limit);
}

export function searchSpaceGroupTabs(
  group: IApp,
  tabs: IApp[],
  folders: { id: string; name: string }[],
  query: string,
): IApp[] {
  const name = `${group.sessionName || group.name} ${group.sessionSlug || ''} ${
    folders.find((folder) => folder.id === group.folderId)?.name || ''
  }`;
  if (matches(name, query)) return tabs;
  return tabs.filter((tab) =>
    matches(`${name} ${tab.customName || tab.name} ${tab.url}`, query),
  );
}

// Normalizing is the slow part, so each tab's text is prepared once and reused per keystroke.
const tabText = new WeakMap<IApp, { folder: string; title: string; all: string }>();
function searchableTab(tab: IApp, folder: string) {
  const saved = tabText.get(tab);
  if (saved?.folder === folder) return saved;
  const title = normalize(tab.customName || tab.name);
  const text = {
    folder,
    title,
    all: `${title} ${normalize(
      `${tab.url} ${tab.sessionName || ''} ${tab.sessionSlug || ''} ${folder}`,
    )}`,
  };
  tabText.set(tab, text);
  return text;
}

/** Every tab of a space by page, address, group or collection; page names first. */
export function searchSpaceTabs(
  tabs: IApp[],
  folders: { id: string; name: string }[],
  query: string,
): IApp[] {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return tabs.filter((tab) => !tab.archived);
  const names = new Map(folders.map((folder) => [folder.id, folder.name]));
  const titled: IApp[] = [];
  const others: IApp[] = [];
  for (const tab of tabs) {
    if (tab.archived) continue;
    const text = searchableTab(tab, names.get(tab.folderId || '') || '');
    if (terms.every((term) => text.title.includes(term))) titled.push(tab);
    else if (terms.every((term) => text.all.includes(term))) others.push(tab);
  }
  return [...titled, ...others];
}

/** Match sidebar metadata only; callers exclude locked tab details. */
export function filterSpaceGroups(
  groups: IApp[],
  folders: { id: string; name: string }[],
  query: string,
  tabs: IApp[] = [],
): IApp[] {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return groups;
  const names = new Map(folders.map((folder) => [folder.id, folder.name]));
  const byGroup = new Map<string, IApp[]>();
  tabs.forEach((tab) => {
    if (tab.archived) return;
    const groupKey = key(tab);
    const groupTabs = byGroup.get(groupKey) || [];
    groupTabs.push(tab);
    byGroup.set(groupKey, groupTabs);
  });
  return groups.filter((group) => {
    const name = normalize(
      `${group.sessionName || group.name} ${group.sessionSlug || ''} ${
        names.get(group.folderId || '') || ''
      }`,
    );
    return (
      terms.every((term) => name.includes(term)) ||
      (byGroup.get(key(group)) || []).some((tab) =>
        matches(`${name} ${tab.customName || tab.name} ${tab.url}`, query),
      )
    );
  });
}
