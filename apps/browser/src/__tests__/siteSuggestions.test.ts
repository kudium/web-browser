import { completionSuffix, siteSuggestions } from '../utils/siteSuggestions';
import { isNavigationAddress } from '../utils/addressDetection';
import { resolveAddress } from '../utils/navigation';
import type { HistoryRecord } from '../browser/history';

let id = 0;
const visit = (url: string, times = 1, profile = 'work'): HistoryRecord[] =>
  Array.from({ length: times }, () => ({ id: `${(id += 1)}`, url, title: 'Page', profile, visitedAt: Date.now() - id }));

it('completes a site visited more than once from a bare word, at its root and known scheme', () => {
  const records = [...visit('https://www.github.com/kudium/browser?tab=1', 2), ...visit('http://intranet.test:8080/a', 2)];
  const { completion } = siteSuggestions(records, 'gith');
  expect(completion).toMatchObject({ host: 'github.com', url: 'https://www.github.com/', visited: true });
  expect(completionSuffix('gith', completion)).toBe('ub.com');
  expect(completionSuffix('https://www.Gith', siteSuggestions(records, 'https://www.Gith').completion)).toBe('ub.com');
  expect(siteSuggestions(records, 'intra').completion?.url).toBe('http://intranet.test:8080/');
});

it('only offers once-visited and common sites as rows until an address is clearly intended', () => {
  expect(siteSuggestions([], 'yout').completion).toBeUndefined();
  expect(siteSuggestions([], 'yout').sites[0]).toMatchObject({ host: 'youtube.com', name: 'YouTube', visited: false });
  expect(siteSuggestions([], 'youtube.').completion?.host).toBe('youtube.com');
  expect(siteSuggestions(visit('https://example.org/'), 'exam').completion).toBeUndefined();
  expect(siteSuggestions([], 'hacker n').sites[0].host).toBe('news.ycombinator.com');
  expect(siteSuggestions([], 'com').sites.every((site) => site.host.startsWith('com') || site.name?.toLowerCase().startsWith('com'))).toBe(true);
});

it('never extends a finished address, pages or mentions', () => {
  const records = [...visit('https://example.com.au/', 5), ...visit('https://github.com/', 5)];
  expect(siteSuggestions(records, 'example.com').completion).toBeUndefined();
  expect(siteSuggestions(records, 'github.com')).toMatchObject({ completion: undefined });
  expect(siteSuggestions(records, 'github.com').sites.map((site) => site.host)).not.toContain('github.com');
  expect(siteSuggestions(records, 'github.com/k')).toEqual({ sites: [] });
  expect(siteSuggestions(records, '@git')).toEqual({ sites: [] });
  expect(completionSuffix('gith ', siteSuggestions(records, 'gith').completion)).toBe('');
});

it('keeps locked groups out and ranks frequent sites first', () => {
  const records = [...visit('https://gitea.test/', 2), ...visit('https://github.com/', 6), ...visit('https://gitsecret.test/', 9, 'locked')];
  const { sites, completion } = siteSuggestions(records, 'git', { hiddenProfiles: new Set(['locked']), limit: 10 });
  expect(completion?.host).toBe('github.com');
  expect(sites.map((site) => site.host).slice(0, 2)).toEqual(['github.com', 'gitea.test']);
  expect(sites.some((site) => site.host === 'gitsecret.test')).toBe(false);
});

it.each([
  ['node.js tutorial', false], ['3.5 inches in cm', false], ['1.5', false], ['node.js', false], ['me.you@example.com', false],
  ['what is asp.net', false], ['example.com', true], ['example.com/a b', true], ['localhost', true], ['localhost:3000/x', true],
  ['192.168.1.1', true], ['999.1.1.1', false], ['münchen.de', true], ['app.internal:8080', true], ['https://anything', true],
])('tells addresses from searches: %s', (text, address) => {
  expect(isNavigationAddress(text)).toBe(address);
});

it('searches dotted phrases and opens local servers over HTTP', () => {
  expect(resolveAddress('node.js tutorial')).toBe('https://duckduckgo.com/?q=node.js%20tutorial');
  expect(resolveAddress('localhost:3000/app')).toBe('http://localhost:3000/app');
  expect(resolveAddress('https://localhost:3000')).toBe('https://localhost:3000/');
});
