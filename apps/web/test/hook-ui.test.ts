import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { hookIndexPage, hookPublishPage } from '../src/hook-pages';
import { Button } from '../src/components/web-ui';
import { createApp } from '../src/app';
import type { Database } from '../src/db';

test('hook editor preserves native form fields inside Radix controls', () => {
  const html = hookPublishPage();
  expect(html).toContain('radix-themes');
  expect(html).toContain('data-accent-color="teal"');
  expect(html).toContain('/assets/radix-themes.css?v=');
  expect(html).toContain('rt-TextFieldRoot');
  expect(html).toMatch(/<input[^>]*name="name"/);
  expect(html).toMatch(/<input[^>]*type="radio"[^>]*name="applicability"[^>]*checked=""[^>]*value="site"/);
  expect(html).toMatch(/<textarea[^>]*name="after"/);
  expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*data-action-context/);
  expect(html).toContain('data-hook-button-template');
  expect(html).toContain('data-hook-textarea-template');
  expect(html).toMatch(/<button[^>]*type="button"[^>]*data-add-action/);
  expect(html).toMatch(/<button[^>]*type="button"[^>]*data-remove-action/);
  expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Publish hook/);
});
test('shared button preserves the native submit default and explicit non-submit actions', () => {
  expect(renderToStaticMarkup(createElement(Button, null, 'Save'))).toContain('type="submit"');
  expect(renderToStaticMarkup(createElement(Button, { type: 'button' }, 'Cancel'))).toContain('type="button"');
});
test('Radix styles and the web integration stylesheet are served locally', async () => {
  const app = createApp({ db: {} as Database, assetOrigins: [] });
  for (const path of ['/assets/radix-themes.css', '/assets/ui.css']) {
    const response = await app.request(path);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/css');
    expect(await response.text()).toContain('.radix-themes');
  }
});


test('editor assets bundle locally and inline editor styles use a per-response CSP nonce', async () => {
  const app = createApp({ db: {} as Database, assetOrigins: [] });
  app.get('/editor-fixture', c => c.html(hookPublishPage(undefined, c.get('styleNonce'))));
  const first = await app.request('/editor-fixture');
  const html = await first.text();
  const nonce = html.match(/src="\/assets\/hook-editor.js"[^>]*nonce="([^"]+)"/)?.[1];
  expect(nonce).toBeTruthy();
  expect(first.headers.get('Content-Security-Policy')).toContain(`'nonce-${nonce}'`);
  expect(first.headers.get('Content-Security-Policy')).not.toContain("'unsafe-inline'");
  const second = await app.request('/editor-fixture');
  expect(second.headers.get('Content-Security-Policy')).not.toContain(`'nonce-${nonce}'`);
  const bundle = await app.request('/assets/hook-editor.js');
  expect(bundle.status).toBe(200);
  expect(bundle.headers.get('Content-Type')).toContain('javascript');
  expect(await bundle.text()).toContain('hook-source-replaced');
});


test('only links inside sentences underline on hover', async () => {
  const app = createApp({ db: {} as Database, assetOrigins: [] });
  for (const path of ['/assets/site.css', '/assets/hooks.css', '/assets/account.css', '/assets/ui.css', '/assets/home.css', '/assets/whats-new.css']) {
    const css = await (await app.request(path)).text();
    const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selector, body]) => selector.includes(':hover') && /text-decoration:\s*underline/.test(body))
      .map(([, selector]) => selector.trim());
    expect(rules).toEqual(path === '/assets/site.css' ? ['p a:not([class]):hover'] : []);
  }
});

test('marketplace filters keep the search and leave defaults out of links', () => {
  const html = hookIndexPage({ items: [], nextCursor: undefined } as unknown as Parameters<typeof hookIndexPage>[0], { q: 'reader', kind: 'site', site: 'github.com', sort: 'trending' });
  expect(html).toContain('href="/hooks?q=reader&amp;kind=general&amp;sort=trending"');
  expect(html).toContain('href="/hooks?q=reader&amp;kind=site&amp;sort=trending"');
  expect(html).toContain('aria-label="Stop filtering by github.com"');
  expect(html).toMatch(/<input[^>]*type="hidden"[^>]*name="kind"[^>]*value="site"/);
  const plain = hookIndexPage({ items: [], nextCursor: undefined } as unknown as Parameters<typeof hookIndexPage>[0], { q: '', kind: 'all', site: '' });
  expect(plain).toContain('href="/hooks?kind=general"');
  expect(plain).not.toContain('data-hook-popover');
});
