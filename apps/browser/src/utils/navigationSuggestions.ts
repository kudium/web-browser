import {isDeviceLink} from '../browser/devices';
import type { IApp } from '../types';
import { isLocalFileURL, localPathURL } from './localFileURL';
import { parseTabReference } from '../browser/tabReferences';
import { isNavigationAddress } from './addressDetection';
import { normalizeSearchText, searchableTab } from './spaceGroupSearch';
export { isNavigationAddress };
/** Shared local tab matching for address entry and command navigation. */
export function matchNavigationTabs(apps: IApp[], query: string, limit = 6): IApp[] {
  if (limit <= 0) return [];
  const terms = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
  const results: IApp[] = [];
  for (const app of apps) {
    if (app.archived || (app.url === 'about:blank' && !app.customName)) continue;
    if (terms.length) {
      const {all} = searchableTab(app);
      if (!terms.every(term => all.includes(term))) continue;
    }
    results.push(app);
    if (results.length === limit) break;
  }
  return results;
}
export function navigationSuggestionTitle(query: string) {
  if (isDeviceLink(query.trim())) return 'Open Devices';
  const reference = parseTabReference(query.trim());
  if (reference) return reference.tab ? 'Focus tab' : 'Focus group';
  if (isLocalFileURL(query.trim()) || localPathURL(query.trim())) return `Open ${query.trim()}`;
  return isNavigationAddress(query) ? `Visit ${query.trim()}` : `Search for “${query.trim()}”`;
}
