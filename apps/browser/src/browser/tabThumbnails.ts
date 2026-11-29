export interface TabThumbnail {
  id: string;
  identity?: string;
  image?: string;
}
export interface TabThumbnailUpdate {
  reset?: boolean;
  updates: TabThumbnail[];
}
/** Profile and website changes must never reuse another site's preview. */
export function tabThumbnailIdentity(profile: string, url: string) {
  try {
    const page = new URL(url);
    if (!['http:', 'https:'].includes(page.protocol)) return undefined;
    return JSON.stringify([profile, page.origin]);
  } catch { return undefined; }
}
