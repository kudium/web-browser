import type { IApp } from '../types';
import { groupKey } from '../utils/groups';

export { parseTabReference, parseCollectionReference, collectionDeepLink } from '../../../../packages/browser-reference';
import { parseTabReference, validReferenceFallback } from '../../../../packages/browser-reference';

export function tabDeepLink(tab: IApp, groupOnly = false): string {
  const group = groupKey(tab);
  const url = new URL(`kudium://${groupOnly ? 'group' : 'tab'}/${encodeURIComponent(groupOnly ? group : tab.id)}`);
  if (!groupOnly) url.searchParams.set('group', group);
  url.searchParams.set('space', tab.spaceId || 'default');
  return url.href;
}
/** A deliberate Copy for AI action includes a bounded website recovery URL. */
export function tabAIReference(tab: IApp): string {
  const reference = tabDeepLink(tab);
  const fallback = validReferenceFallback(tab.url);
  if (!fallback) return reference;
  const url = new URL(reference);
  url.searchParams.set('fallback', fallback);
  return url.href.length <= 4096 ? url.href : reference;
}
/** A tab ID alone is insufficient: a moved tab must not open in the wrong group. */
export function resolveTabReference(value: string, tabs: IApp[]): IApp | undefined {
  const reference = parseTabReference(value);
  if (!reference) return undefined;
  return tabs.find((tab) => !tab.archived && groupKey(tab) === reference.group &&
    (tab.spaceId || 'default') === reference.space && (!reference.tab || tab.id === reference.tab));
}
