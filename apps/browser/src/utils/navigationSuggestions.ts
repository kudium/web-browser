import type { IApp } from '../types';
import { isLocalFileURL, localPathURL } from './localFileURL';
import { parseTabReference } from '../browser/tabReferences';
/** Shared local tab matching for address entry and command navigation. */
export function matchNavigationTabs(apps: IApp[], query: string, limit = 6): IApp[] {
  const term = query.trim().toLowerCase();
  return apps.filter(app => !app.archived && `${app.customName || app.name} ${app.url}`.toLowerCase().includes(term)).slice(0, limit);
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
