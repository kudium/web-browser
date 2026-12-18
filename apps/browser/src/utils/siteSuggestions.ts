import type { HistoryRecord } from '../browser/history';
import { popularSites } from '../browser/popularSites';

export interface SiteSuggestion {
  /** Website name without www, including any port. */
  host: string;
  name?: string;
  url: string;
  visited: boolean;
}
interface VisitedSite { host: string; url: string; profile: string; visits: number; score: number; last: number }

const DAY = 86400000;
const bareHost = (host: string) => host.replace(/^www\./, '');
const indexes = new WeakMap<HistoryRecord[], VisitedSite[]>();

/** One entry per website and login profile; reused until history changes. */
function visitedSites(records: HistoryRecord[]): VisitedSite[] {
  const saved = indexes.get(records);
  if (saved) return saved;
  const now = Date.now();
  const sites = new Map<string, VisitedSite>();
  for (const { url: address, profile, visitedAt } of records) {
    let url: URL;
    try { url = new URL(address); } catch { continue; }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) continue;
    const host = bareHost(url.host);
    const key = `${profile}\n${host}`;
    const site = sites.get(key) || { host, url: '', profile, visits: 0, score: 0, last: -1 };
    if (visitedAt > site.last) { site.url = `${url.origin}/`; site.last = visitedAt; }
    site.visits += 1;
    // The same recency weight as page history suggestions.
    site.score += 1 / (1 + Math.max(0, now - visitedAt) / DAY / 7);
    sites.set(key, site);
  }
  const result = [...sites.values()];
  indexes.set(records, result);
  return result;
}

const typedHost = (query: string) =>
  query.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');

/**
 * Websites matching what was typed: visited ones first, then common ones.
 * `completion` is a site confident enough to finish inline, as `gith` → `ub.com`.
 */
export function siteSuggestions(
  records: HistoryRecord[],
  query: string,
  { hiddenProfiles = new Set<string>(), profile, limit = 3 }: {
    hiddenProfiles?: Set<string>;
    profile?: string;
    limit?: number;
  } = {}
): { sites: SiteSuggestion[]; completion?: SiteSuggestion } {
  const term = typedHost(query);
  if (!term || /^[@#]/.test(term) || /[/?]/.test(term)) return { sites: [] };
  const address = term.includes('.') || /^(https?:|www\.)/i.test(query.trim());
  const visited = new Map<string, VisitedSite>();
  for (const site of visitedSites(records)) {
    if (hiddenProfiles.has(site.profile) || (profile && site.profile !== profile)) continue;
    const known = visited.get(site.host);
    visited.set(site.host, !known ? site : {
      ...(known.last > site.last ? known : site),
      visits: known.visits + site.visits, score: known.score + site.score,
    });
  }
  const names = new Map(popularSites);
  const rank = (host: string) => {
    if (host.startsWith(term)) return 2;
    // `slack` finds app.slack.com; the ending alone (`com`) finds nothing.
    const labels = host.split('.');
    if (labels.some((label, index) => index > 0 && index < labels.length - 1 && label.length > 2 && label !== 'com' &&
      labels.slice(index).join('.').startsWith(term))) return 1;
    return names.get(host)?.toLowerCase().startsWith(term) ? 1 : 0;
  };
  const known = [...visited.values()]
    .filter((site) => site.host !== term && rank(site.host))
    .sort((a, b) => rank(b.host) - rank(a.host) || b.score - a.score || a.host.localeCompare(b.host));
  const common = term.length < 2 ? [] : popularSites
    .filter(([host]) => host !== term && !visited.has(host) && rank(host))
    .sort(([a], [b]) => rank(b) - rank(a));
  const sites: SiteSuggestion[] = [
    ...known.map(({ host, url }) => ({ host, url, name: names.get(host), visited: true })),
    ...common.map(([host, name]) => ({ host, name, url: `https://${host}/`, visited: false })),
  ];
  // A word alone completes only to a site visited more than once, so ordinary
  // searches are never hijacked. Typing a dot shows an address was intended.
  // A finished address is left alone: example.com never becomes example.com.au.
  const finished = visited.has(term) || names.has(term);
  const ended = /\.([a-z]{2}|com|net|org|app|dev|gov|edu)$/.test(term);
  const completion = finished ? undefined : sites.find((site) => site.host.startsWith(term) && !(ended && site.host[term.length] === '.') &&
    (address || (visited.get(site.host)?.visits || 0) > 1));
  return { sites: sites.slice(0, limit), completion };
}

/** The characters completing `query` to the site's address. */
export const completionSuffix = (query: string, site: SiteSuggestion | undefined) =>
  site && query === query.trimEnd() ? site.host.slice(typedHost(query).length) : '';

/** The most visited websites across login profiles, for an empty command bar. */
export function topSites(
  records: HistoryRecord[],
  { hiddenProfiles = new Set<string>(), excludedHosts = new Set<string>(), limit = 6 }: {
    hiddenProfiles?: Set<string>;
    excludedHosts?: Set<string>;
    limit?: number;
  } = {}
): (SiteSuggestion & { profile: string })[] {
  const merged = new Map<string, VisitedSite>();
  for (const site of visitedSites(records)) {
    if (hiddenProfiles.has(site.profile) || excludedHosts.has(site.host)) continue;
    const known = merged.get(site.host);
    merged.set(site.host, !known ? site : {
      ...(known.last > site.last ? known : site),
      visits: known.visits + site.visits, score: known.score + site.score,
    });
  }
  const names = new Map(popularSites);
  return [...merged.values()]
    .sort((a, b) => b.score - a.score || a.host.localeCompare(b.host))
    .slice(0, limit)
    .map(({ host, url, profile }) => ({ host, url, profile, name: names.get(host), visited: true }));
}
