import { getDomain } from 'tldts';
import { aiGroupId } from '../browser/aiGroups';
import { resolveLinkRoute, type LinkRoutingRule } from '../browser/linkRouting';
import type { IApp } from '../types';
import { isQuickTab } from './quickTabs';
import { indexGroupTabs, normalizeSearchText } from './spaceGroupSearch';

type Space = { id: string; name: string };

export function webHostname(url: URL) {
  return url.protocol === 'https:' || url.protocol === 'http:'
    ? url.hostname.replace(/\.$/, '')
    : '';
}

export interface SiteGroup {
  id: string;
  source: IApp;
  space: Space;
  hosts: Set<string>;
  tabs: IApp[];
}

/** One index per visible workspace snapshot. No history, cookies or network lookups.
 * Defer the entire build until a consumer needs it, and discard it on replacement. */
export function groupSiteIndex(tabs: IApp[], spaces: Space[]) {
  const bySpace = new Map(spaces.map((space) => [space.id, space]));
  const groups = new Map<string, SiteGroup>();
  const byHost = new Map<string, Set<string>>();
  for (const [id, members] of indexGroupTabs(tabs)) {
    const source = members[0];
    const space = bySpace.get(source.spaceId || 'default');
    if (!space || isQuickTab(source)) continue;
    const group = {
      id,
      source,
      space,
      hosts: new Set<string>(),
      tabs: members,
    };
    groups.set(id, group);
    for (const tab of members) {
      if (!/^https?:/i.test(tab.url)) continue;
      let host: string;
      try {
        host = webHostname(new URL(tab.url));
      } catch {
        continue;
      }
      if (!host || group.hosts.has(host)) continue;
      group.hosts.add(host);
      let ids = byHost.get(host);
      if (!ids) {
        ids = new Set();
        byHost.set(host, ids);
      }
      ids.add(id);
    }
  }
  // Only the chooser needs related domains. Private suffixes keep tenants apart.
  let byDomain: Map<string, Set<string>> | undefined;
  const domainOf = (host: string) =>
    getDomain(host, { allowPrivateDomains: true });
  function related(host: string) {
    const domain = domainOf(host);
    if (!domain) return undefined;
    if (!byDomain) {
      byDomain = new Map();
      for (const [name, ids] of byHost) {
        const site = domainOf(name);
        if (!site) continue;
        const matches = byDomain.get(site) || new Set<string>();
        ids.forEach((id) => matches.add(id));
        byDomain.set(site, matches);
      }
    }
    return byDomain.get(domain);
  }
  function destination(url: URL, rules: LinkRoutingRule[]) {
    const host = webHostname(url);
    if (!host) return undefined;
    const rule =
      rules.length && resolveLinkRoute(url.href, rules, spaces, tabs);
    if (rule) return { spaceId: rule.spaceId, source: rule.source };
    const matches = byHost.get(host);
    if (matches?.size !== 1) return undefined;
    const match = groups.get(matches.values().next().value!)!;
    return { spaceId: match.space.id, source: match.source };
  }
  return { groups, byHost, related, destination };
}
export type GroupSiteIndex = ReturnType<typeof groupSiteIndex>;

/** Prepare search strings once, outside the keystroke path. Never index locked sites for search. */
export function groupSuggestions(
  index: GroupSiteIndex,
  host: string,
  current: IApp | undefined,
  recent: IApp[],
  locked: (tab: IApp) => boolean,
) {
  const exact = index.byHost.get(host);
  const related = index.related(host);
  const currentId = current && aiGroupId(current);
  const order = new Set([...recent.map(aiGroupId), ...index.groups.keys()]);
  const buckets = [[], [], [], []] as GroupSuggestion[][];
  for (const id of order) {
    const group = index.groups.get(id);
    if (!group) continue;
    const { source, space, hosts } = group;
    const isLocked = locked(source);
    const name = source.sessionName || source.name;
    const alias = source.sessionSlug ? '@' + source.sessionSlug : '';
    const rank =
      currentId === id
        ? 0
        : isLocked
          ? 3
          : exact?.has(id)
            ? 1
            : related?.has(id)
              ? 2
              : 3;
    const text = normalizeSearchText(
      [name, alias, space.name, ...(isLocked ? [] : hosts)].join(' '),
    );
    buckets[rank].push({
      id,
      name,
      alias,
      space,
      source,
      text,
      locked: isLocked,
      reason: ['Current', 'Same website', 'Related site', ''][rank],
    });
  }
  return buckets.flat();
}

export interface GroupSuggestion {
  id: string;
  name: string;
  alias: string;
  space: Space;
  source?: IApp;
  text: string;
  locked: boolean;
  reason: string;
}

export function filterGroupSuggestions(rows: GroupSuggestion[], query: string) {
  const terms = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
  return terms.length
    ? rows.filter((row) => terms.every((term) => row.text.includes(term)))
    : rows;
}
