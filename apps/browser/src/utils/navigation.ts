import {isDeviceLink} from '../browser/devices';
import {
  defaultSearchEngines,
  searchUrl,
  validateSearchEngines,
} from '../browser/searchEngines';
import { IApp } from '../types';
import { parseTabReference } from '../browser/tabReferences';
import { isLocalServer, isNavigationAddress } from './addressDetection';
import { isLocalFileURL, localPathURL } from './localFileURL';

export function cachedSearchEngines() {
  try {
    const saved = localStorage.getItem('kudiumbrowser-search-engines');
    if (saved) return validateSearchEngines(JSON.parse(saved));
  } catch {
    /* Built-in engines remain available while preferences load. */
  }
  return defaultSearchEngines;
}

export function defaultSearchEngine(engines = cachedSearchEngines()) {
  const id = localStorage.getItem('kudiumbrowser-search-engine');
  return engines.find((entry) => entry.id === id) || engines[0];
}

export function resolveAddress(value: string): string {
  const input = value.trim();
  if (!input) throw new Error('Enter a website or search term.');
  const local = localPathURL(input);
  if (local) return local;
  if (/^file:/i.test(input)) {
    if (!isLocalFileURL(input)) throw new Error('Enter a local file URL, such as file:///Users/name/document.html.');
    return new URL(input).href;
  }
  if (isDeviceLink(input) || parseTabReference(input)) return new URL(input).href;
  if (/^kudium:\/\/install-hook(?:[/?#]|$)/i.test(input)) return new URL(input).href;
  if (/^kudium:/i.test(input)) throw new Error('Unsupported or invalid Kudium reference.');
  if (!isNavigationAddress(input)) return searchUrl(defaultSearchEngine(), input);
  const url = new URL(
    /^https?:\/\//i.test(input) ? input : `${isLocalServer(input) ? 'http' : 'https'}://${input}`
  );
  if (!['https:', 'http:'].includes(url.protocol))
    throw new Error('Use HTTP or HTTPS.');
  return url.href;
}

export function sharesOrigin(source: IApp | undefined, url: string): boolean {
  try {
    return Boolean(
      source && new URL(url).origin !== 'null' && new URL(source.url).origin === new URL(url).origin
    );
  } catch {
    return false;
  }
}
