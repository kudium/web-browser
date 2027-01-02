import { cachedWebsiteIcon, decodedSiteIcon, prepareWebsiteIcons, siteIconFallback } from '../browser/siteIcons';
import type { IApp } from '../types';

const icon = 'data:image/png;base64,aW1hZ2U=';
const tab = (url: string, sessionId = 'work'): IApp => ({ id: url, name: 'Page', url, sessionId, icon });

it('indexes icons lazily once per snapshot and preserves origin, profile and fallback order', () => {
  const read = jest.fn(() => 'https://unrelated.test/');
  const tabs = [
    { ...tab('other'), get url() { return read(); } },
    tab('https://example.com/first'),
    { ...tab('https://example.com/last'), icon: 'data:image/png;base64,YQ==' },
    { ...tab('https://example.com/broken'), icon: 'data:image/png;base64,?' },
    tab('https://example.com/personal', 'personal'),
  ];
  const lookup = prepareWebsiteIcons(tabs);
  expect(read).not.toHaveBeenCalled();
  expect(lookup('https://example.com/', 'work')).toBe(tabs[2].icon);
  expect(lookup('https://example.com/', 'personal')).toBe(icon);
  expect(lookup('https://example.com/', 'other')).toBe('');
  expect(lookup('http://example.com/', 'work')).toBe('');
  expect(read).toHaveBeenCalledTimes(1);
  expect(prepareWebsiteIcons([])('https://example.com/', 'work')).toBe('');
});

it('reuses saved logos across paths only in the exact origin and login profile', () => {
  const tabs = [tab('https://example.com/old')];
  expect(cachedWebsiteIcon(tabs, 'https://example.com/new', 'work')).toBe(icon);
  for (const url of ['http://example.com/', 'https://example.com:8443/', 'https://sub.example.com/', 'about:blank'])
    expect(cachedWebsiteIcon(tabs, url, 'work')).toBe('');
  expect(cachedWebsiteIcon(tabs, 'https://example.com/', 'personal')).toBe('');
  expect(cachedWebsiteIcon([{ ...tabs[0], sessionProfileId: 'shared' }], 'https://example.com/', 'shared')).toBe(icon);
});

it('uses archived saved icons but never a custom icon or unchecked remote image', () => {
  const source = { ...tab('https://example.com/'), archived: true, customIconEmoji: '🐈' };
  expect(cachedWebsiteIcon([source], source.url, 'work')).toBe(icon);
  expect(cachedWebsiteIcon([{ ...source, icon: 'https://other.example/icon.png' }], source.url, 'work')).toBe('');
  expect(decodedSiteIcon(`data:image/png;base64,${'a'.repeat(65536)}`)).toBe(false);
  expect(decodedSiteIcon('data:image/svg+xml,<svg/>')).toBe(false);
});

it('uses matching domain words for system emoji and domain initials for other sites', () => {
  expect(siteIconFallback('https://mail.example.com/', 'Inbox')).toBe('✉️');
  expect(siteIconFallback('https://www.music.example.com/')).toBe('🎵');
  expect(siteIconFallback('https://www.example.com/', 'Welcome')).toBe('E');
  expect(siteIconFallback(undefined, 'Project')).toBe('P');
  expect(siteIconFallback()).toBe('🌐');
  expect(siteIconFallback('about:blank', 'about:blank')).toBe('🌐');
});
