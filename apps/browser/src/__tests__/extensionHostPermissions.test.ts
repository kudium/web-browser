import { coversHostPattern } from '../main/extensionHostPermissions';

it.each([
  ['https://*/*', 'https://api.example.com/*', true],
  ['https://*/*', 'http://api.example.com/*', false],
  ['https://*/*', '*://api.example.com/*', false],
  ['*://*.example.com/*', 'https://example.com/*', true],
  ['https://*.example.com/*', 'https://api.example.com/*', true],
  ['https://*.example.com/*', 'https://notexample.com/*', false],
  ['https://*.example.com/*', 'https://example.com.other.test/*', false],
  ['https://example.com/*', 'https://*.example.com/*', false],
  ['https://*/*', '<all_urls>', false],
  ['<all_urls>', 'chrome-extension://other/*', false],
  ['https://*/*', 'https://example.com@evil.org/*', false],
] as const)('checks %s against %s', (grant, query, covered) => {
  expect(coversHostPattern(grant, query)).toBe(covered);
});
