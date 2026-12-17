import { expect, test } from 'bun:test';
import { createApp } from '../src/app';
import { MemoryRelayStore } from '../src/relay/store';
import { accountPage } from '../src/account-pages';

test('dashboard relay management requires a session, same-origin mutations and device ownership', async () => {
  const base = 'https://browser.kudium.com';
  const auth: any = { options: { baseURL: base }, api: { getSession: async ({ headers }: { headers: Headers }) => {
    const cookie = headers.get('cookie');
    return cookie === 'session=alice' || cookie === 'session=bob' ? { user: { id: cookie } } : null;
  } } };
  const app = createApp({ db: {} as any, auth, assetOrigins: [], relay: {store:new MemoryRelayStore()} });
  const call = (path: string, method = 'GET', cookie?: string, origin = base) => app.request(base + path, {
    method, headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
    ...(method === 'POST' ? { body: JSON.stringify({ name: '<img src=x onerror=bad()>' }) } : {}),
  });
  expect((await call('/relay/devices')).status).toBe(401);
  expect((await call('/relay/devices', 'POST', 'session=alice', 'https://evil.example')).status).toBe(403);
  const response = await call('/relay/devices', 'POST', 'session=alice');
  expect(response.status).toBe(201);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  const created = await response.json();
  expect(created.deviceToken).toMatch(/^kd_/);
  const listing = await (await call('/relay/devices', 'GET', 'session=alice')).text();
  expect(listing).toContain(created.deviceId);
  expect(listing).not.toContain(created.deviceToken);
  expect((await call(`/relay/devices/${created.deviceId}`, 'DELETE', 'session=bob')).status).toBe(403);
  expect((await call(`/relay/devices/${created.deviceId}`, 'DELETE', 'session=alice', 'https://evil.example')).status).toBe(403);
  expect((await call(`/relay/devices/${created.deviceId}`, 'DELETE', 'session=alice')).status).toBe(200);
});

test('account dashboard exposes manual pairing without embedding tokens', () => {
  const html = accountPage('Alice', 'alice@example.com', { usedBytes: 0, recordCount: 0, quotas: { bytes: 1000 } });
  expect(html).toContain('Browser connections');
  expect(html).toContain('Create device token');
  expect(html).toMatch(/data-relay-secret="true" hidden=""/);
  expect(html).toContain('/assets/account-relay.js?v=');
  expect(html).not.toContain('kd_');
});

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

class RelayElement {
  children: RelayElement[] = [];
  listeners: Record<string, (event?: any) => any> = {};
  content = ''; value = ''; type = ''; className = ''; disabled = false; hidden = false;
  parent?: RelayElement;
  set textContent(value: string) { this.content = value; this.children = []; }
  get textContent(): string { return this.content + this.children.map(child => child.textContent).join(''); }
  append(...children: RelayElement[]) { for (const child of children) { child.parent = this; this.children.push(child); } }
  prepend(child: RelayElement) { child.parent = this; this.children.unshift(child); }
  replaceChildren(...children: RelayElement[]) { this.content = ''; this.children = []; this.append(...children); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
  addEventListener(name: string, listener: (event?: any) => any) { this.listeners[name] = listener; }
  focus() {} select() {}
}

test('device dashboard loads lazily and keeps one-time tokens out of lists and storage', async () => {
  const list = new RelayElement(), feedback = new RelayElement(), secret = new RelayElement(), token = new RelayElement();
  const refresh = new RelayElement(), copy = new RelayElement(), done = new RelayElement(), name = new RelayElement();
  name.value = 'My Mac'; secret.hidden = true;
  const form = Object.assign(new RelayElement(), { reportValidity: () => true, elements: Object.assign([name], { name }) });
  const controls: Record<string, RelayElement> = { '[data-relay-list]': list, '[data-relay-feedback]': feedback, '[data-relay-secret]': secret, '[data-relay-token]': token, '[data-relay-refresh]': refresh, '[data-relay-copy]': copy, '[data-relay-done]': done, '[data-relay-create]': form };
  const listeners: Record<string, (event?: any) => any> = {}, requests: any[] = [], copied: string[] = [];
  const credential = 'kd_abcdefghijklmnopqrstuvwxyz';
  let failLoad = false;
  runInNewContext(readFileSync(new URL('../public/account-relay.js', import.meta.url), 'utf8'), {
    document: { querySelector: () => ({ querySelector: (selector: string) => controls[selector] }), createElement: () => new RelayElement() },
    window: { addEventListener: (name: string, listener: any) => { listeners[name] = listener; } }, AbortSignal,
    navigator: { clipboard: { writeText: async (value: string) => { copied.push(value); } } },
    fetch: async (url: string, options: any) => {
      requests.push({ url, options });
      if (options.method === 'POST') { failLoad = true; return { ok: true, json: async () => ({ deviceToken: credential }) }; }
      return { ok: !failLoad, status: failLoad ? 503 : 200, json: async () => ({ devices: [{ deviceId: 'abcdefghijklmnop', name: '<img onerror=evil()>', online: false }] }) };
    },
  });
  const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  expect(requests).toHaveLength(0);
  listeners['kudium-workspace-view']({ detail: 'devices' }); await settle();
  expect(requests).toHaveLength(1);
  expect(list.textContent).toContain('<img onerror=evil()>');
  form.listeners.submit({ preventDefault() {} }); await settle();
  expect(token.value).toBe(credential);
  expect(secret.hidden).toBe(false); // Follow-up load failed, but the token is still available.
  expect(list.textContent).not.toContain(credential);
  expect(feedback.textContent).not.toContain(credential);
  expect(requests[1].options.credentials).toBe('same-origin');
  expect(requests[1].options.headers.Authorization).toBeUndefined();
  await copy.listeners.click(); expect(copied).toEqual([credential]);
  done.listeners.click(); expect(token.value).toBe(''); expect(secret.hidden).toBe(true);
  token.value = credential; listeners.pagehide(); expect(token.value).toBe('');
});
