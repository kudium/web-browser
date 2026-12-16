import { isNavigationAddress } from '../utils/addressDetection';
import type { SearchEngine } from './searchEngines';

const services: { host: RegExp; url: string }[] = [
  { host: /^(www\.|html\.|lite\.)?duckduckgo\.com$/, url: 'https://duckduckgo.com/ac/?type=list&q=%s' },
  { host: /^(www\.|m\.|music\.)?youtube\.com$/, url: 'https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&oe=utf-8&q=%s' },
  { host: /^(www\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})$/, url: 'https://www.google.com/complete/search?client=firefox&oe=utf-8&q=%s' },
  { host: /^(www\.)?bing\.com$/, url: 'https://www.bing.com/osjson.aspx?query=%s' },
  { host: /^search\.brave\.com$/, url: 'https://search.brave.com/api/suggest?q=%s' },
  { host: /^(www\.)?ecosia\.org$/, url: 'https://ac.ecosia.org/autocomplete?type=list&q=%s' },
];

/** The engine's own suggestion address, or nothing for engines without one. */
export function suggestionURL(engine: SearchEngine, query: string): string | undefined {
  let host = '';
  try { host = new URL(engine.url.replaceAll('%s', 'search')).hostname.toLowerCase(); } catch { return undefined; }
  const wiki = /^([a-z-]{2,12})\.(?:m\.)?wikipedia\.org$/.exec(host);
  const url = wiki
    ? `https://${wiki[1] === 'www' ? 'en' : wiki[1]}.wikipedia.org/w/api.php?action=opensearch&limit=8&search=%s`
    : services.find((service) => service.host.test(host))?.url;
  return url?.replaceAll('%s', encodeURIComponent(query.trim()));
}

/** Only ordinary search text leaves the browser while typing. */
export function suggestableQuery(value: string): boolean {
  const query = value.trim();
  if (query.length < 2 || query.length > 100) return false;
  if (isNavigationAddress(query) || /^[@#/~\\]|:\/\/|^[a-z]+:\S/i.test(query)) return false;
  // Addresses, card or phone numbers, and pasted keys or passwords stay local.
  if (/\S@\S/.test(query) || /\d(?:[ -]?\d){8,}/.test(query)) return false;
  return !query.split(/\s+/).some((word) =>
    word.length > 40 || (word.length >= 12 && /\d/.test(word) && /\p{L}/u.test(word)) ||
    (word.length >= 8 && /\d/.test(word) && /\p{L}/u.test(word) && /[^\p{L}\p{N}.,'’-]/u.test(word)));
}

/** OpenSearch responses: [query, [suggestion, …], …]. */
export function parseSuggestions(text: string, query: string): string[] {
  const data = JSON.parse(text);
  if (!Array.isArray(data) || !Array.isArray(data[1])) return [];
  const seen = new Set([query.trim().toLowerCase()]);
  const suggestions: string[] = [];
  for (const entry of data[1]) {
    if (typeof entry !== 'string') continue;
    // eslint-disable-next-line no-control-regex -- Suggestions are shown as one plain line.
    const suggestion = entry.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]+/g, ' ').trim();
    if (!suggestion || suggestion.length > 200 || seen.has(suggestion.toLowerCase())) continue;
    seen.add(suggestion.toLowerCase());
    suggestions.push(suggestion);
    if (suggestions.length === 8) break;
  }
  return suggestions;
}
