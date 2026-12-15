import type { IApp } from '../types';
import { isLocalFileURL, localPathURL } from './localFileURL';
import { parseTabReference } from '../browser/tabReferences';
import { createSearchMatcher } from './spaceGroupSearch';
/** Shared local tab matching for address entry and command navigation. */
export function matchNavigationTabs(apps: IApp[], query: string, limit = 6): IApp[] {
  if (limit <= 0) return [];
  const matches = createSearchMatcher(query);
  const results: IApp[] = [];
  for (const app of apps) {
    if (app.archived || !matches(`${app.customName || app.name} ${app.url} ${app.sessionName || ''} ${app.sessionSlug || ''}`)) continue;
    results.push(app);
    if (results.length === limit) break;
  }
  return results;
}
export function isNavigationAddress(query: string) {
  return /^(https?:\/\/|localhost[:/]|[\w-]+\.[\w.-]+)/i.test(query.trim());
}
export function navigationSuggestionTitle(query: string) {
  const reference = parseTabReference(query.trim());
  if (reference) return reference.tab ? 'Focus tab' : 'Focus group';
  if (isLocalFileURL(query.trim()) || localPathURL(query.trim())) return `Open ${query.trim()}`;
  return isNavigationAddress(query) ? `Visit ${query.trim()}` : `Search for “${query.trim()}”`;
}
