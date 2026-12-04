import type { IApp } from '../types';
import { loginProfileKey } from '../utils/groups';

export function siteIconOrigin(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password ? parsed.origin : undefined;
  } catch { return undefined; }
}

/** Only bounded, decoded PNGs can bypass the image-loading placeholder. */
export function decodedSiteIcon(icon: string | undefined): boolean {
  return !!icon && icon.length <= 65536 && /^data:image\/png;base64,[a-z\d+/]+={0,2}$/i.test(icon);
}

export function cachedWebsiteIcon(tabs: IApp[], url: string, profile: string): string {
  const origin = siteIconOrigin(url);
  if (!origin) return '';
  for (let index = tabs.length - 1; index >= 0; index -= 1) {
    const tab = tabs[index];
    if (loginProfileKey(tab) === profile && siteIconOrigin(tab.url) === origin && decodedSiteIcon(tab.icon)) return tab.icon;
  }
  return '';
}

const semanticIcons: Record<string, string> = {
  mail: '✉️', email: '✉️', calendar: '📅', music: '🎵', video: '🎬', photos: '📷',
  maps: '🗺️', books: '📚', docs: '📄', news: '📰', weather: '☀️', games: '🎮',
};

export function siteIconFallback(url?: string, title?: string): string {
  let label = '';
  try {
    const parsed = new URL(url || '');
    if (!['http:', 'https:'].includes(parsed.protocol)) return '🌐';
    if (siteIconOrigin(parsed.href)) label = parsed.hostname.replace(/^www\./, '');
  } catch { /* Nonwebsite items can use their title. */ }
  label = label || title?.trim() || '';
  const words = label.toLowerCase().split(/[.\s_-]+/);
  const semantic = words.find(word => semanticIcons[word]);
  if (semantic) return semanticIcons[semantic];
  const initial = Array.from(label).find(character => /[\p{L}\p{N}]/u.test(character));
  return initial?.toLocaleUpperCase() || '🌐';
}
