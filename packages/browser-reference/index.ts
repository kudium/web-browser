export interface TabReference { group: string; space: string; tab?: string }
export interface CollectionReference { collection: string; space: string }
const validId = (value: string) => !!value && value.length <= 300 && !/[\u0000-\u001f\u007f]/.test(value);
/** Collection references identify a scope, never a permission grant. */
export function parseCollectionReference(value: string): CollectionReference | undefined {
  if (value.length > 4096) return undefined;
  try {
    if (/[\u0000-\u0020\u007f]/.test(value)) return undefined;
    decodeURIComponent(value);
    const url = new URL(value);
    if (url.protocol !== 'kudium:' || url.hostname !== 'collection' || url.username || url.password || url.port || url.hash) return undefined;
    if ([...url.searchParams.keys()].some(key => key !== 'space') || url.searchParams.getAll('space').length > 1) return undefined;
    const collection = decodeURIComponent(url.pathname.slice(1));
    const space = url.searchParams.get('space') || 'default';
    if (!validId(collection) || !validId(space) || url.pathname.slice(1).includes('/')) return undefined;
    return { collection, space };
  } catch { return undefined; }
}

export function collectionDeepLink(collection: string, space = 'default'): string {
  if (!validId(collection) || !validId(space)) throw new Error('Invalid collection reference.');
  const url = new URL(`kudium://collection/${encodeURIComponent(collection)}`);
  url.searchParams.set('space', space);
  return url.href;
}
/** Version 1: opaque identifiers, never credentials, URLs or executable commands. */
export function parseTabReference(value: string): TabReference | undefined {
  if (value.length > 4096) return undefined;
  try {
    // URLSearchParams tolerates invalid escapes; references must be unambiguous.
    if (/[\u0000-\u0020\u007f]/.test(value)) return undefined;
    decodeURIComponent(value);
    const url = new URL(value);
    if (url.protocol !== 'kudium:' || !['tab', 'group'].includes(url.hostname) || url.username || url.password || url.port || url.hash) return undefined;
    if ([...url.searchParams.keys()].some((key) => !['group', 'space'].includes(key)) ||
        [...url.searchParams.keys()].some((key) => url.searchParams.getAll(key).length !== 1)) return undefined;
    const id = decodeURIComponent(url.pathname.slice(1));
    if (!validId(id) || url.pathname.slice(1).includes('/')) return undefined;
    const group = url.hostname === 'group' ? id : url.searchParams.get('group') || '';
    const space = url.searchParams.get('space') || 'default';
    if (!validId(group) || !validId(space) || (url.hostname === 'group' && url.searchParams.has('group'))) return undefined;
    return { group, space, ...(url.hostname === 'tab' ? { tab: id } : {}) };
  } catch { return undefined; }
}
