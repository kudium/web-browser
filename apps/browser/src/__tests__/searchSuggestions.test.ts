import { net } from 'electron';
import { parseSuggestions, suggestableQuery, suggestionURL } from '../browser/searchSuggestions';
import { defaultPreferences } from '../browser/preferences';
import { searchSuggestions, registerSearchSuggestions } from '../main/searchSuggestions';

const handlers: Record<string, (...args: any[]) => unknown> = {};
jest.mock('electron', () => ({
  net: { fetch: jest.fn() },
  ipcMain: { handle: (name: string, handler: (...args: any[]) => unknown) => { handlers[name] = handler; } },
}));
let mockPreferences: any;
jest.mock('../main/preferences', () => ({ getBrowserPreferences: () => mockPreferences }));
let mockPrivate = false;
jest.mock('../main/privateSessions', () => ({ isPrivateSession: () => mockPrivate }));
const fetch = net.fetch as jest.Mock;
const reply = (body: unknown, ok = true) => ({ ok, headers: new Map(), text: async () => JSON.stringify(body) });
const sender = () => ({ session: {} }) as any;
beforeEach(() => {
  mockPreferences = { ...defaultPreferences }; mockPrivate = false;
  fetch.mockReset().mockResolvedValue(reply(['q', ['weather today', 'WEATHER', 'weather today', 7, 'weather\nlondon']]));
});

it('uses each search engine’s own service and none for other sites', () => {
  const at = (url: string) => suggestionURL({ id: 'x', name: 'x', url }, 'a b');
  expect(at('https://duckduckgo.com/?q=%s')).toBe('https://duckduckgo.com/ac/?type=list&q=a%20b');
  expect(at('https://www.google.co.uk/search?q=%s')).toContain('www.google.com/complete/search');
  expect(at('https://www.youtube.com/results?search_query=%s')).toContain('ds=yt');
  expect(at('https://fr.wikipedia.org/w/index.php?search=%s')).toContain('https://fr.wikipedia.org/');
  expect(at('https://jira.example.com/search?q=%s')).toBeUndefined();
  expect(at('https://google.com.evil.test/?q=%s')).toBeUndefined();
});

it.each(['a', 'github.com', 'https://x.test', 'me@example.com', '@group', '#tag', '/Users/me', '~/file', 'kudium:x',
  '4111 1111 1111 1111', 'Tr0ub4dor&3', 'ghp_16C7e42F292c6912E7710c838347Ae178B4a', 'x'.repeat(101),
])('keeps private or non-search text on this device: %s', (text) => {
  expect(suggestableQuery(text)).toBe(false);
});
it.each(['weather london', 'node.js tutorial', 'iphone 17 price', "what's on tv", 'c++ vs rust'])('suggests for %s', (text) => {
  expect(suggestableQuery(text)).toBe(true);
});

it('cleans replies and repeats answers from memory without cookies', async () => {
  expect(parseSuggestions('{"a":1}', 'x')).toEqual([]);
  expect(await searchSuggestions(sender(), 'weather')).toEqual(['weather today', 'weather london']);
  expect(await searchSuggestions(sender(), 'Weather ')).toHaveLength(2);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: 'omit' });
});

it('sends nothing when turned off, in private windows or for an unsupported engine', async () => {
  mockPreferences.searchSuggestions = false;
  expect(await searchSuggestions(sender(), 'turned off')).toEqual([]);
  mockPreferences.searchSuggestions = true; mockPrivate = true;
  expect(await searchSuggestions(sender(), 'private text')).toEqual([]);
  mockPrivate = false;
  expect(await searchSuggestions(sender(), 'unknown engine', 'missing')).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});

it('stays quiet on failure, cancels the previous request and rejects untrusted callers', async () => {
  fetch.mockResolvedValueOnce(reply([], false));
  expect(await searchSuggestions(sender(), 'server error')).toEqual([]);
  fetch.mockRejectedValueOnce(new Error('offline'));
  expect(await searchSuggestions(sender(), 'offline now')).toEqual([]);
  const window = sender();
  fetch.mockImplementationOnce((_url, { signal }) => new Promise((_resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('aborted'))); }));
  const first = searchSuggestions(window, 'first words');
  await searchSuggestions(window, 'second words');
  expect(await first).toEqual([]);
  registerSearchSuggestions(() => false);
  expect(() => handlers['browser-search-suggestions']({ sender: window, senderFrame: undefined }, 'x')).toThrow('Untrusted');
});
