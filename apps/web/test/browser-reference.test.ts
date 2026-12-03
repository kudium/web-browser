import { expect, test } from 'bun:test';
import { createApp } from '../src/app';
import type { Database } from '../src/db';
const app = createApp({ db: {} as Database, assetOrigins: [] });
test('launch page offers only a validated explicit app link without caching or automatic launch', async () => {
  const link = 'kudium://tab/one?group=work&space=default';
  const response = await app.request(`/open?link=${encodeURIComponent(link)}`);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  const html = await response.text();
  expect(html).toContain('href="kudium://tab/one?group=work&amp;space=default"');
  expect(html).toContain('href="/download"');
  expect(html).not.toContain('<script');
});
test('invalid or duplicate links cannot create executable app or web redirects', async () => {
  for (const link of ['javascript:alert(1)', 'kudium://delete/one', 'kudium://tab/one?group=work&run=delete']) {
    const response = await app.request(`/open?link=${encodeURIComponent(link)}`);
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain('class="open"');
  }
  expect((await app.request('/open?link=a&link=b')).status).toBe(400);
});
