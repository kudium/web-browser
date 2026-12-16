import { expect, test } from 'bun:test';
import { createApp } from '../src/app';
import type { Database } from '../src/db';

const app = createApp({ db: {} as Database, assetOrigins: [] });
const path = '/assets/product/kudium-launch-v1.mp4';

test('video streams with a content length and byte range support', async () => {
  const response = await app.request(path);
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('video/mp4');
  expect(response.headers.get('accept-ranges')).toBe('bytes');
  const size = Number(response.headers.get('content-length'));
  expect(size).toBeGreaterThan(1000);
  await response.body?.cancel();
  const range = await app.request(path, { headers: { Range: 'bytes=0-1023' } });
  expect(range.status).toBe(206);
  expect(range.headers.get('content-range')).toBe(`bytes 0-1023/${size}`);
  expect((await range.arrayBuffer()).byteLength).toBe(1024);
  const tail = await app.request(path, { headers: { Range: 'bytes=-512' } });
  expect(tail.status).toBe(206);
  expect(tail.headers.get('content-range')).toBe(`bytes ${size - 512}-${size - 1}/${size}`);
  expect((await tail.arrayBuffer()).byteLength).toBe(512);
});

test('invalid or unsatisfiable byte ranges return 416 and unknown videos stay private', async () => {
  for (const Range of ['bytes=999999999-', 'bytes=5-2', 'bytes=-0', 'bytes=-', 'bytes=0-1,4-5']) {
    const response = await app.request(path, { headers: { Range } });
    expect(response.status).toBe(416);
    expect(response.headers.get('content-range')).toMatch(/^bytes \*\/\d+$/);
  }
  expect((await app.request('/assets/product/unpublished.mp4')).status).toBe(404);
});
