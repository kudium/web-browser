import { ipcMain, net, type WebContents } from 'electron';
import { parseSuggestions, suggestableQuery, suggestionURL } from '../browser/searchSuggestions';
import { getBrowserPreferences } from './preferences';
import { isPrivateSession } from './privateSessions';

const LIFETIME = 5 * 60000, LIMIT = 100, DEADLINE = 1500, MAX_BYTES = 65536;
const cache = new Map<string, { at: number; items: string[] }>();
const pending = new WeakMap<WebContents, AbortController>();

/** Never throws: suggestions are optional and must not interrupt typing. */
export async function searchSuggestions(sender: WebContents, query: unknown, engineId?: unknown): Promise<string[]> {
  // Each keystroke replaces the previous request from the same window.
  pending.get(sender)?.abort();
  const preferences = getBrowserPreferences();
  if (typeof query !== 'string' || !preferences.searchSuggestions ||
    isPrivateSession(sender.session) || !suggestableQuery(query)) return [];
  const engines = preferences.searchEngines;
  const engine = engines.find((entry) => entry.id === (engineId ?? preferences.searchEngine)) ||
    (engineId === undefined ? engines[0] : undefined);
  const url = engine && suggestionURL(engine, query.toLowerCase());
  if (!url) return [];
  const saved = cache.get(url);
  if (saved && Date.now() - saved.at < LIFETIME) return saved.items;
  const request = new AbortController();
  pending.set(sender, request);
  const timer = setTimeout(() => request.abort(), DEADLINE);
  try {
    // No cookies: the engine sees the text, not the person's signed-in account.
    const response = await net.fetch(url, { credentials: 'omit', cache: 'no-store', signal: request.signal });
    if (!response.ok || Number(response.headers.get('content-length')) > MAX_BYTES) return [];
    const text = await response.text();
    if (text.length > MAX_BYTES) return [];
    const items = parseSuggestions(text, query);
    cache.delete(url);
    cache.set(url, { at: Date.now(), items });
    if (cache.size > LIMIT) cache.delete(cache.keys().next().value!);
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    if (pending.get(sender) === request) pending.delete(sender);
  }
}

export function registerSearchSuggestions(isTrusted: (contents: WebContents) => boolean) {
  ipcMain.handle('browser-search-suggestions', (event, query: unknown, engineId?: unknown) => {
    if (event.senderFrame !== event.sender.mainFrame || !isTrusted(event.sender))
      throw new Error('Untrusted search suggestion request');
    return searchSuggestions(event.sender, query, engineId);
  });
}
