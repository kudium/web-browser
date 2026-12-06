import { resolveAddress, sharesOrigin } from '../utils/navigation';
import { IApp } from '../types';
import { isLocalFileURL, localDocumentNavigation } from '../utils/localFileURL';

it('opens local file URLs without searching and preserves query and fragment', () => {
  const file = 'file:///Users/example/CloudStorage/Company/Attestation Letter.html?print=1#signature';
  expect(resolveAddress(file)).toBe(file.replace('Attestation Letter', 'Attestation%20Letter'));
  expect(resolveAddress('file:///C:/Documents/letter.html')).toBe('file:///C:/Documents/letter.html');
  expect(() => resolveAddress('file://remote-server/share/letter.html')).toThrow('local file URL');
  expect(() => resolveAddress('file:relative.html')).toThrow('local file URL');
});

it('keeps remote pages outside local navigation and does not share opaque origins', () => {
  const file = 'file:///Users/example/letter.html';
  expect(isLocalFileURL(file)).toBe(true);
  expect(localDocumentNavigation(file, 'file:///Users/example/other.html')).toBe(true);
  expect(localDocumentNavigation('https://example.com', file)).toBe(false);
  expect(localDocumentNavigation('about:blank', file)).toBe(false);
  expect(localDocumentNavigation(file, 'file://remote-server/share/letter.html')).toBe(false);
  expect(sharesOrigin({ url: file } as IApp, 'file:///Users/example/other.html')).toBe(false);
});

it('normalizes URLs and searches and shares only exact origins', () => {
  const source = { url: 'https://example.com/inbox' } as IApp;
  expect(resolveAddress('example.com/messages')).toBe(
    'https://example.com/messages'
  );
  expect(resolveAddress('browser tips')).toBe(
    'https://duckduckgo.com/?q=browser%20tips'
  );
  expect(sharesOrigin(source, 'https://example.com/settings')).toBe(true);
  expect(sharesOrigin(source, 'https://other.com')).toBe(false);
  expect(sharesOrigin(source, 'http://example.com')).toBe(false);
  expect(sharesOrigin(source, 'https://example.com:8443')).toBe(false);
  expect(sharesOrigin(undefined, 'https://example.com')).toBe(false);
});

it('preserves hook-install deep links instead of searching for them', () => {
  const link = 'kudium://install-hook?url=https%3A%2F%2Fbrowser.kudium.com%2Fv1%2Fhooks%2Febae2914-f663-4291-8e2d-373360e2cf03%2Fversions%2F1%2Fpackage';
  expect(resolveAddress(link)).toBe(link);
});
