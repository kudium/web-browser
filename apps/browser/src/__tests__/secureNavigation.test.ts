/** @jest-environment node */
import { EventEmitter } from 'events';
import { InsecurePages } from '../browser/advancedPreferences';
import {
  insecureAddress,
  insecureFallback,
  SECURE_TIMEOUT,
  secureResponse,
  trackSecureNavigation,
} from '../main/secureNavigation';

function fixture(mode: InsecurePages = 'upgrade') {
  let listener: any;
  const session = {
    webRequest: {
      onBeforeRequest: (_filter: unknown, value: unknown) => {
        listener = value;
      },
    },
  };
  const add = (id: number) => {
    const contents = Object.assign(new EventEmitter(), {
      id,
      session,
      isDestroyed: () => false,
      isLoading: () => false as boolean,
      stop: jest.fn(),
      loadURL: jest.fn(async () => {}),
      navigationHistory: {
        getActiveIndex: () => 2,
        getEntryAtIndex: () => ({ url: 'https://old.example.com/' }),
        removeEntryAtIndex: jest.fn(),
      },
    });
    const ask = jest.fn();
    return {
      contents,
      ask,
      page: trackSecureNavigation(contents as any, () => mode, ask),
    };
  };
  return {
    add,
    request: (url: string, details = {}) => {
      const reply = jest.fn();
      listener(
        { id: 1, webContentsId: 1, resourceType: 'mainFrame', method: 'GET', url, ...details },
        reply
      );
      return reply.mock.calls[0][0];
    },
  };
}
const url = 'http://old.example.com/';
const secure = 'https://old.example.com/';
const flush = () => new Promise((resolve) => { setImmediate(resolve); });

it('separates local, guessable and other public addresses', () => {
  for (const local of [
    'http://localhost:3000', 'http://app.localhost', 'http://router/', 'http://nas.local',
    'http://shop.test', 'http://api.internal', 'http://192.168.1.1', 'http://127.0.0.1:80',
    'http://[::1]/', 'http://[fd00::1]/', 'http://[fe80::1]/', 'http://10.0.0.4',
  ]) expect([local, insecureAddress(local)]).toEqual([local, 'local']);
  for (const value of ['http://example.com', 'http://a.github.io', 'http://example.co.uk./'])
    expect([value, insecureAddress(value)]).toEqual([value, 'upgrade']);
  for (const value of ['http://example.com:8080', 'http://93.184.216.34', 'http://[2606:4700::1]/'])
    expect([value, insecureAddress(value)]).toEqual([value, 'plain']);
  expect(insecureAddress('https://example.com')).toBeUndefined();
  expect(insecureAddress('not a url')).toBeUndefined();
});
it('upgrades only top-level page views in tracked tabs', () => {
  const { add, request } = fixture();
  add(1);
  expect(request(url)).toEqual({ redirectURL: secure });
  expect(request(url, { id: 2, method: 'POST' })).toEqual({ cancel: false });
  expect(request(url, { id: 3, resourceType: 'image' })).toEqual({ cancel: false });
  expect(request(url, { id: 4, webContentsId: 9 })).toEqual({ cancel: false });
  expect(request('http://localhost/', { id: 5 })).toEqual({ cancel: false });
});
it('leaves pages alone when the group allows them', () => {
  const { add, request } = fixture('allow');
  add(1);
  expect(request(url)).toEqual({ cancel: false });
  expect(request('http://93.184.216.34/', { id: 2 })).toEqual({ cancel: false });
});
it('returns the right tab to HTTP once and remembers the host', async () => {
  const { add, request } = fixture();
  const other = add(2);
  const { contents, page } = add(1);
  request(url);
  expect(page.requiresValidCertificate(`${secure}path`)).toBe(true);
  expect(page.requiresValidCertificate('https://other.example/')).toBe(false);
  expect(page.failed(-102, secure)).toBe(true);
  expect(insecureFallback(contents as any)).toBeDefined();
  await flush();
  expect(contents.loadURL).toHaveBeenCalledWith(url);
  expect(other.contents.loadURL).not.toHaveBeenCalled();
  await flush();
  expect(insecureFallback(contents as any)).toBeUndefined();
  expect(request(url, { id: 2 })).toEqual({ cancel: false });
});
it('reports failures HTTP would share, and failures of other pages, normally', () => {
  const { add, request } = fixture();
  const { page, contents } = add(1);
  request(url);
  expect(page.failed(-106, secure)).toBe(false);
  request(url, { id: 2 });
  expect(page.failed(-102, 'https://elsewhere.example/')).toBe(false);
  expect(page.failed(-102, secure)).toBe(false);
  expect(contents.loadURL).not.toHaveBeenCalled();
});
it('does not loop when HTTPS redirects back to HTTP', () => {
  const { add, request } = fixture();
  add(1);
  expect(request(url)).toEqual({ redirectURL: secure });
  request(secure);
  expect(request(url)).toEqual({ cancel: false });
});
it('falls back for the tab that timed out, but not after an answer or a stop', async () => {
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  try {
    const { add, request } = fixture();
    const first = add(1);
    const second = add(2);
    request(url, { webContentsId: 2 });
    // Chromium sends the upgraded address through the same rule.
    request(secure, { webContentsId: 2 });
    jest.advanceTimersByTime(SECURE_TIMEOUT);
    await flush();
    expect(second.contents.loadURL).toHaveBeenCalledWith(url);
    expect(first.contents.loadURL).not.toHaveBeenCalled();
    for (const finish of [
      () => first.contents.emit('did-navigate'),
      () => first.contents.emit('did-stop-loading'),
      () => secureResponse(first.contents.session as any, 1),
      () => first.page.failed(-3, secure),
      () => request('https://www.new.example.com/', { id: 7 }),
      () => first.contents.emit('did-start-navigation', {}, 'https://next.example/', false, true),
    ]) {
      request('http://new.example.com/', { id: 7 });
      finish();
      jest.advanceTimersByTime(SECURE_TIMEOUT);
      await flush();
    }
    expect(first.contents.loadURL).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});
it('asks before any insecure page, then opens only the approved host', () => {
  const { add, request } = fixture('ask');
  const { page, ask, contents } = add(1);
  expect(request(url)).toEqual({ redirectURL: secure });
  expect(page.failed(-107, secure)).toBe(true);
  expect(ask).toHaveBeenLastCalledWith(url);
  expect(contents.loadURL).not.toHaveBeenCalled();
  const port = 'http://example.com:8080/';
  expect(request(port, { id: 2 })).toEqual({ cancel: true });
  expect(page.failed(-20, port)).toBe(true);
  expect(ask).toHaveBeenLastCalledWith(port);
  page.allow(port);
  expect(contents.loadURL).toHaveBeenCalledWith(port);
  expect(request(port, { id: 3 })).toEqual({ cancel: false });
  expect(request(url, { id: 4 })).toEqual({ redirectURL: secure });
});
it('never replaces a page the user opens while returning to HTTP', async () => {
  const { add, request } = fixture();
  const { contents, page } = add(1);
  contents.isLoading = () => true;
  request(url);
  page.failed(-102, secure);
  await flush();
  contents.emit('did-start-navigation', {}, 'https://next.example/', false, true);
  contents.emit('did-stop-loading');
  await flush();
  expect(contents.loadURL).not.toHaveBeenCalled();
});
it('cancels a queued HTTP fallback when a new page starts before the next turn', async () => {
  const { add, request } = fixture();
  const { contents, page } = add(1);
  request(url);
  page.failed(-102, secure);
  contents.emit('did-start-navigation', {}, 'https://next.example/', false, true);
  await flush();
  expect(contents.loadURL).not.toHaveBeenCalled();
  expect(request(url, { id: 2 })).toEqual({ redirectURL: secure });
});
