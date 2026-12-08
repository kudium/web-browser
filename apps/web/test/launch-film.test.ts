import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { createApp } from '../src/app';
import type { Database } from '../src/db';

const app = createApp({ db: {} as Database, assetOrigins: [] });
const path = '/assets/product/kudium-launch-v1.mp4';

test('launch film waits for interaction and has a keyboard and no-JS path', async () => {
  const html = await (await app.request('/')).text();
  const section = html.match(/<section class="launch-film"[\s\S]*?<\/section>/)?.[0] || '';
  expect(section).toContain('See Kudium in action.');
  expect(section).toContain('loading="lazy"');
  expect(section).toContain('preload="none"');
  expect(section).toContain('playsInline=""');
  expect(section).toContain('<noscript>');
  expect(section).toContain('aria-controls="launch-film-video"');
  expect(section).toContain('Choose a video');
  expect(section).toContain('>Space search</button>');
  expect(section.match(/<video/g)).toHaveLength(1);
  expect(html).not.toContain('See space search in action');
  const video = section.match(/<video[^>]*>/)?.[0] || '';
  expect(video).not.toMatch(/\ssrc=/);
  expect(video).toContain('hidden=""');
  expect((await app.request('/assets/product/kudium-launch-v1.webp')).headers.get('content-type')).toBe('image/webp');
});

async function playerFixture() {
  let click: (() => void) | undefined;
  let focused = false;
  let cancelled = false;
  const poster = { src: 'overview.webp' };
  const duration = { textContent: '41 seconds' };
  const link = { href: path };
  const button = { hidden: false, setAttribute: () => {}, querySelector: () => poster, addEventListener: (_: string, callback: () => void) => { click = callback; } };
  const error = { hidden: true, querySelector: () => link };
  const video = { src: '', dataset: { src: path }, hidden: true, addEventListener: () => {}, hasAttribute: () => !!video.src, setAttribute: () => {}, removeAttribute: () => { video.src = ''; }, pause: () => {}, load: () => { cancelled = true; }, querySelector: () => link, focus: () => { focused = true; }, play: () => Promise.reject(new Error('blocked')) };
  const choices = [path, '/assets/product/demo/space-search.mp4?v=15'].map((src, index) => {
    let pressed = String(index === 0);
    let select: (() => void) | undefined;
    return { dataset: { filmSrc: src, filmPoster: index ? 'search.webp' : 'overview.webp', filmLabel: index ? 'Space search' : 'Overview', filmDuration: index ? '7 seconds' : '41 seconds' }, getAttribute: () => pressed, setAttribute: (_: string, value: string) => { pressed = value; }, addEventListener: (_: string, callback: () => void) => { select = callback; }, click: () => select!() };
  });
  const document = { querySelector: () => ({ querySelectorAll: () => choices, querySelector: (selector: string) => selector === '.launch-film-play' ? button : selector === 'video' ? video : selector === '[data-film-duration]' ? duration : error }) };
  runInNewContext(await Bun.file(new URL('../public/launch-film.js', import.meta.url)).text(), { document });
  return { video, button, poster, duration, choices, error, click: () => click!(), focused: () => focused, cancelled: () => cancelled };
}

test('only clicking Play assigns the source, with controls retained if play is blocked', async () => {
  const { video, button, click, focused } = await playerFixture();
  expect(video.src).toBe('');
  click();
  await Promise.resolve();
  expect(video.src).toBe(path);
  expect(video.hidden).toBe(false);
  expect(button.hidden).toBe(true);
  expect(focused()).toBe(true);
});

test('switching videos cancels the old media and waits for another Play', async () => {
  const player = await playerFixture();
  player.click();
  player.choices[1].click();
  expect(player.cancelled()).toBe(true);
  expect(player.video.src).toBe('');
  expect(player.video.hidden).toBe(true);
  expect(player.button.hidden).toBe(false);
  expect(player.poster.src).toBe('search.webp');
  expect(player.duration.textContent).toBe('7 seconds');
  player.click();
  expect(player.video.src).toBe('/assets/product/demo/space-search.mp4?v=15');
  player.choices[0].click();
  expect(player.video.src).toBe('');
  expect(player.poster.src).toBe('overview.webp');
  await Promise.resolve();
});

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
