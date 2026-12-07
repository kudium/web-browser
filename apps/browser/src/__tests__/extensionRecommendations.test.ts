import { BITWARDEN_EXTENSION, extensionStoreTab } from '../browser/extensionRecommendations';
import type { IApp } from '../types';

it('opens the official recommendation with the selected installation scope', () => {
  const tab = extensionStoreTab(undefined, 'all', BITWARDEN_EXTENSION.url);
  expect(tab).toMatchObject({ name: 'Bitwarden', url: BITWARDEN_EXTENSION.url, extensionInstallTarget: 'all', archived: false });
  expect(tab.id).toBeTruthy();
  expect(tab.sessionId).toBeTruthy();
});

it('reuses the existing store tab and changes scope without losing its workspace identity', () => {
  const existing = { id: 'store', sessionId: 'store-session', name: 'Store', icon: '', url: 'https://chromewebstore.google.com/', archived: true, group: 'work', extensionInstallTarget: 'all' } as IApp;
  const tab = extensionStoreTab(existing, 'personal', BITWARDEN_EXTENSION.url);
  expect(tab).toMatchObject({ id: 'store', sessionId: 'store-session', group: 'work', archived: false, url: BITWARDEN_EXTENSION.url, extensionInstallTarget: 'personal' });
  expect(existing.archived).toBe(true);
  expect(existing.url).toBe('https://chromewebstore.google.com/');
});

it('preserves the generic store destination and rejects unreviewed recommendation URLs', () => {
  const existing = { id: 'store', url: 'https://chromewebstore.google.com/category/extensions' } as IApp;
  expect(extensionStoreTab(existing, 'work').url).toBe(existing.url);
  for (const url of ['https://example.com/', `${BITWARDEN_EXTENSION.url}?other=1`, 'javascript:alert(1)']) {
    expect(() => extensionStoreTab(existing, 'all', url)).toThrow('Unknown extension recommendation');
  }
});
