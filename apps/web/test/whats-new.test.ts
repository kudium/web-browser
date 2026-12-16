import { expect, test } from 'bun:test';
import { createApp } from '../src/app';
import type { Database } from '../src/db';
import { whatsNew } from '../src/whats-new';

const app = createApp({ db: {} as Database, assetOrigins: [] });

test('the latest release is open and every earlier one is one click away', async () => {
  const response = await app.request('/whats-new');
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain(`Version ${whatsNew[0].version}`);
  expect(html).toContain('Activity you can trace');
  expect(html).toContain('href="/releases"');
  // The browser deep-links to these ids.
  for (const release of whatsNew) expect(html.match(new RegExp(`id="release-${release.version.replaceAll('.', '\\.')}"`, 'g'))).toHaveLength(1);
  expect(html.match(/<details[^>]*data-release="/g)).toHaveLength(whatsNew.length - 1);
  expect(html).not.toMatch(/<details[^>]*\sopen/);
  for (const asset of ['whats-new.css', 'whats-new.js']) expect((await app.request(`/assets/${asset}`)).status).toBe(200);
});
