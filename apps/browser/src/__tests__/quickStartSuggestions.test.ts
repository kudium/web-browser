import { defaultSearchEngines, recentSearches, searchedText } from '../browser/searchEngines';
import { topSites } from '../utils/siteSuggestions';

const now = Date.now();
const visit = (url: string, profile = 'default', ago = 0) => ({ id: `${url}${ago}`, url, title: '', profile, visitedAt: now - ago });

it('reads the search text from an engine results page only', () => {
  expect(searchedText(defaultSearchEngines, 'https://www.google.com/search?q=flights+to+lisbon&hl=en')).toBe('flights to lisbon');
  expect(searchedText(defaultSearchEngines, 'https://duckduckgo.com/?q=%C3%A9t%C3%A9')).toBe('été');
  expect(searchedText(defaultSearchEngines, 'https://www.google.com/maps?q=lisbon')).toBeUndefined();
  expect(searchedText(defaultSearchEngines, 'https://example.com/search?q=lisbon')).toBeUndefined();
  expect(searchedText(defaultSearchEngines, 'not a url')).toBeUndefined();
});

it('lists distinct recent searches newest first and skips locked groups', () => {
  const records = [
    visit('https://www.google.com/search?q=old', 'default', 5000),
    visit('https://www.google.com/search?q=Weather', 'default', 100),
    visit('https://duckduckgo.com/?q=weather', 'work', 50),
    visit('https://www.bing.com/search?q=secret', 'locked', 10),
    visit('https://example.com/', 'default', 0),
  ];
  expect(recentSearches(defaultSearchEngines, records, { hiddenProfiles: new Set(['locked']) })).toEqual(['weather', 'old']);
});

it('ranks frequently visited websites across groups, without locked groups or open sites', () => {
  const records = [
    ...Array.from({ length: 4 }, (_, i) => visit(`https://github.com/a${i}`, 'work', i)),
    visit('https://github.com/b', 'default'),
    visit('https://www.example.com/', 'default'),
    visit('https://news.example/', 'default'),
    ...Array.from({ length: 9 }, (_, i) => visit(`https://bank.example/${i}`, 'locked', i)),
  ];
  const sites = topSites(records, { hiddenProfiles: new Set(['locked']), excludedHosts: new Set(['news.example']) });
  expect(sites.map((site) => site.host)).toEqual(['github.com', 'example.com']);
  expect(sites[0].name).toBe('GitHub');
  expect(topSites(records, { limit: 1 })).toHaveLength(1);
});
