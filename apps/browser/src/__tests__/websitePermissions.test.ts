import { EventEmitter } from 'events';
import { systemPreferences, shell } from 'electron';
import { showBrowserDialog } from '../main/dialogs';
import { getBrowserPreferences } from '../main/preferences';
import { getSiteSettings, updateSiteSettings } from '../main/siteSettings';
import {
  websitePermissionHandler,
  websitePermissionCheckHandler,
} from '../main/websitePermissions';

jest.mock('../main/dialogs', () => ({
  showBrowserDialog: jest.fn(),
  websitePermissionDialog: jest.fn(() => ({})),
}));
jest.mock('../main/preferences', () => ({ getBrowserPreferences: jest.fn() }));
jest.mock('../main/siteSettings', () => ({
  ...jest.requireActual('../main/siteSettings'),
  getSiteSettings: jest.fn(),
  updateSiteSettings: jest.fn(),
}));
jest.mock('electron', () => ({
  app: {}, shell: {openExternal: jest.fn()},
  systemPreferences: { getMediaAccessStatus: jest.fn(() => 'granted'), askForMediaAccess: jest.fn() },
}));

beforeEach(() => {
  jest.clearAllMocks();
  (getBrowserPreferences as jest.Mock).mockReturnValue({ permissions: 'ask' });
  (getSiteSettings as jest.Mock).mockReturnValue({
    permissions: {},
    muted: false,
  });
});

function pendingRequest() {
  let answer!: (value: { response: number; checkboxChecked?: boolean }) => void;
  (showBrowserDialog as jest.Mock).mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  const requester = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    getURL: () => 'https://example.com',
  });
  const callback = jest.fn();
  const pending = websitePermissionHandler({} as any, 'profile')(
    requester as any,
    'geolocation',
    callback,
    { requestingUrl: 'https://example.com/path' } as any,
  );
  return { requester, callback, pending, answer };
}

describe.each([
  'persistent-storage',
  'storage-access',
  'top-level-storage-access',
  'fullscreen',
  'clipboard-sanitized-write',
])('%s', (permission) => {
  it.each([
    [undefined, 'ask', true],
    ['ask', 'ask', true],
    ['allow', 'ask', true],
    ['block', 'ask', false],
    ['allow', 'block', false],
    [undefined, 'block', false],
  ])(
    'handles access silently with site %s and global %s',
    async (choice, globalChoice, allowed) => {
      (getBrowserPreferences as jest.Mock).mockReturnValue({
        permissions: globalChoice,
      });
      (getSiteSettings as jest.Mock).mockReturnValue({
        permissions: { [permission]: choice },
      });
      const check = websitePermissionCheckHandler('profile');
      expect(
        check(null, permission as any, 'https://chatgpt.com', {} as any),
      ).toBe(allowed);
      const callback = jest.fn();
      await websitePermissionHandler({} as any, 'profile')(
        { isDestroyed: () => false } as any,
        permission as any,
        callback,
        { requestingUrl: 'https://chatgpt.com/' } as any,
      );
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith(allowed);
      expect(showBrowserDialog).not.toHaveBeenCalled();
      expect(updateSiteSettings).not.toHaveBeenCalled();
    },
  );

  it('denies access without a valid requesting origin', async () => {
    const check = websitePermissionCheckHandler('profile');
    expect(check(null, permission as any, 'null', {} as any)).toBe(false);
    const callback = jest.fn();
    await websitePermissionHandler({} as any, 'profile')(
      { isDestroyed: () => false } as any,
      permission as any,
      callback,
      { requestingUrl: '', isMainFrame: false } as any,
    );
    expect(callback).toHaveBeenCalledWith(false);
    expect(showBrowserDialog).not.toHaveBeenCalled();
  });
});

it('does not extend normal fullscreen access to automatic fullscreen', async () => {
  (getSiteSettings as jest.Mock).mockReturnValue({ permissions: { fullscreen: 'allow' } });
  expect(websitePermissionCheckHandler('profile')(null, 'automatic-fullscreen' as any, 'https://example.com', {} as any)).toBe(false);
  (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 0 });
  const requester = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    getURL: () => 'https://example.com',
  });
  const callback = jest.fn();
  await websitePermissionHandler({} as any, 'profile')(requester as any, 'automatic-fullscreen' as any, callback, { requestingUrl: 'https://example.com' } as any);
  expect(showBrowserDialog).toHaveBeenCalledTimes(1);
  expect(callback).toHaveBeenCalledWith(false);
});

it('allows copying on localhost without a prompt and keeps clipboard reads separate', async () => {
  const requester = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    getURL: () => 'http://localhost:3001/',
  });
  const check = websitePermissionCheckHandler('profile');
  expect(check(requester as any, 'clipboard-sanitized-write', requester.getURL(), {} as any)).toBe(true);
  expect(check(requester as any, 'clipboard-read', requester.getURL(), {} as any)).toBe(false);
  const callback = jest.fn();
  await websitePermissionHandler({} as any, 'profile')(requester as any, 'clipboard-sanitized-write', callback, { requestingUrl: requester.getURL() } as any);
  expect(callback).toHaveBeenCalledWith(true);
  expect(showBrowserDialog).not.toHaveBeenCalled();
  (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 0 });
  const read = jest.fn();
  await websitePermissionHandler({} as any, 'profile')(requester as any, 'clipboard-read', read, { requestingUrl: requester.getURL() } as any);
  expect(showBrowserDialog).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith(false);
});

it('global blocking overrides an open permission prompt without saving approval', async () => {
  const request = pendingRequest();
  (getBrowserPreferences as jest.Mock).mockReturnValue({
    permissions: 'block',
  });
  request.answer({ response: 1 });
  await request.pending;
  expect(request.callback).toHaveBeenCalledWith(false);
  expect(updateSiteSettings).not.toHaveBeenCalled();
  expect(request.requester.listenerCount('did-start-navigation')).toBe(0);
});

it.each(['navigation', 'destruction'])(
  'invalidates a prompt on %s and answers exactly once',
  async (cause) => {
    const request = pendingRequest();
    if (cause === 'navigation') {
      request.requester.emit(
        'did-start-navigation',
        {},
        'https://other.example',
        false,
      );
    } else request.requester.emit('destroyed');
    expect(request.callback).toHaveBeenCalledWith(false);
    request.answer({ response: 1 });
    await request.pending;
    expect(request.callback).toHaveBeenCalledTimes(1);
    expect(updateSiteSettings).not.toHaveBeenCalled();
    expect(request.requester.listenerCount('destroyed')).toBe(0);
  },
);

it('keeps in-page navigation valid and preserves a changed site decision', async () => {
  const request = pendingRequest();
  request.requester.emit(
    'did-start-navigation',
    {},
    'https://example.com/#a',
    true,
  );
  (getSiteSettings as jest.Mock).mockReturnValue({
    permissions: { geolocation: 'block' },
  });
  request.answer({ response: 1 });
  await request.pending;
  expect(request.callback).toHaveBeenCalledWith(false);
  expect(updateSiteSettings).not.toHaveBeenCalled();
});

it('saves approval for the original origin and releases prompt listeners', async () => {
  const request = pendingRequest();
  request.answer({ response: 1, checkboxChecked: true });
  await request.pending;
  expect(request.callback).toHaveBeenCalledWith(true);
  expect(updateSiteSettings).toHaveBeenCalledWith(
    'profile',
    'https://example.com',
    {
      permissions: { geolocation: 'allow' },
    },
  );
  expect(request.requester.listenerCount('did-start-navigation')).toBe(0);
  expect(request.requester.listenerCount('destroyed')).toBe(0);
});

it('does not inherit the parent grant for a subframe without a requesting URL', async () => {
  (getSiteSettings as jest.Mock).mockReturnValue({
    permissions: { geolocation: 'allow' },
  });
  const callback = jest.fn();
  const requester = {
    isDestroyed: () => false,
    getURL: () => 'https://parent.example',
  } as any;
  const handler = websitePermissionHandler({} as any, 'profile');
  await handler(requester, 'geolocation', callback, {
    isMainFrame: false,
    requestingUrl: '',
  });
  expect(callback).toHaveBeenCalledWith(false);
  expect(getSiteSettings).not.toHaveBeenCalled();
  expect(showBrowserDialog).not.toHaveBeenCalled();
  callback.mockClear();
  await handler(requester, 'geolocation', callback, {
    isMainFrame: true,
    requestingUrl: '',
  });
  expect(callback).toHaveBeenCalledWith(true);
  expect(getSiteSettings).toHaveBeenCalledWith(
    'profile',
    'https://parent.example',
  );
});

it('checks media against the reported security origin rather than its embedding page', () => {
  (getSiteSettings as jest.Mock).mockImplementation((_profile, origin) => ({
    permissions: {
      media: origin === 'https://parent.example' ? 'allow' : 'block',
    },
  }));
  const check = websitePermissionCheckHandler('profile');
  expect(
    check(null, 'media', 'https://parent.example', {
      isMainFrame: false,
      securityOrigin: 'https://frame.example',
      embeddingOrigin: 'https://parent.example',
    }),
  ).toBe(false);
  expect(getSiteSettings).toHaveBeenLastCalledWith(
    'profile',
    'https://frame.example',
  );
  expect(
    check(null, 'media', 'https://parent.example', {
      isMainFrame: false,
      securityOrigin: 'null',
    }),
  ).toBe(false);
  expect(
    check(null, 'media', 'https://parent.example', {
      isMainFrame: false,
      securityOrigin: '',
    }),
  ).toBe(false);
  expect(
    check(null, 'media', 'https://parent.example', { isMainFrame: true }),
  ).toBe(true);
});

it('separates camera/microphone checks while retaining legacy combined decisions', () => {
  (getSiteSettings as jest.Mock).mockReturnValue({
    permissions: { media: 'allow', camera: 'block' },
  });
  const check = websitePermissionCheckHandler('profile');
  expect(
    check(null, 'media', 'https://fixture.test', { mediaType: 'audio' } as any),
  ).toBe(true);
  expect(
    check(null, 'media', 'https://fixture.test', { mediaType: 'video' } as any),
  ).toBe(false);
  expect(
    check(null, 'media', 'https://fixture.test', {
      mediaType: 'unknown',
    } as any),
  ).toBe(false);
});

it('a microphone approval does not grant camera access', async () => {
  const requester = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
  });
  (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 1, checkboxChecked: true });
  const callback = jest.fn();
  await websitePermissionHandler({ isDestroyed: () => false } as any, 'profile')(
    requester as any,
    'media',
    callback,
    { requestingUrl: 'https://fixture.test', mediaTypes: ['audio'] } as any,
  );
  expect(callback).toHaveBeenCalledWith(true);
  expect(updateSiteSettings).toHaveBeenCalledWith(
    'profile',
    'https://fixture.test',
    { permissions: { microphone: 'allow' } },
  );
  expect(updateSiteSettings).not.toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    expect.objectContaining({
      permissions: expect.objectContaining({ camera: 'allow' }),
    }),
  );
});

it('allows once without saving and expires document access after navigation', async () => {
  const request = pendingRequest();
  request.answer({ response: 1, checkboxChecked: false });
  await request.pending;
  expect(request.callback).toHaveBeenCalledWith(true);
  expect(updateSiteSettings).not.toHaveBeenCalled();
  const check = websitePermissionCheckHandler('profile');
  expect(check(request.requester as any, 'geolocation', 'https://example.com', {} as any)).toBe(true);
  expect(check(request.requester as any, 'geolocation', 'https://other.example', {} as any)).toBe(false);
  request.requester.emit('did-start-navigation', {}, 'https://example.com/next', false);
  expect(check(request.requester as any, 'geolocation', 'https://example.com', {} as any)).toBe(false);
  expect(request.requester.listenerCount('destroyed')).toBe(0);
});

it.each([false, true])('only remembers Deny when the checkbox is %s', async (remember) => {
  const request = pendingRequest();
  request.answer({ response: 0, checkboxChecked: remember });
  await request.pending;
  expect(request.callback).toHaveBeenCalledWith(false);
  if (remember) expect(updateSiteSettings).toHaveBeenCalledWith('profile', 'https://example.com', { permissions: { geolocation: 'block' } });
  else expect(updateSiteSettings).not.toHaveBeenCalled();
});

async function externalRequest(url = 'hocasa://callback?code=secret') {
  const requester = Object.assign(new EventEmitter(), { isDestroyed: () => false });
  const callback = jest.fn();
  await websitePermissionHandler({} as any, 'profile')(requester as any, 'openExternal', callback,
    { requestingUrl: 'https://backend.hocasa.app/callback', externalURL: url } as any);
  return callback;
}

it('remembers external links for the requesting site and exact protocol', async () => {
  (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 1, checkboxChecked: true });
  const callback = await externalRequest();
  expect(callback).toHaveBeenCalledWith(true);
  expect(updateSiteSettings).toHaveBeenCalledWith('profile', 'https://backend.hocasa.app', { permissions: { 'openExternal:hocasa': 'allow' } });
  expect(JSON.stringify((showBrowserDialog as jest.Mock).mock.calls)).not.toContain('secret');
  (getSiteSettings as jest.Mock).mockReturnValue({ permissions: { 'openExternal:hocasa': 'allow' } });
  (showBrowserDialog as jest.Mock).mockClear();
  expect(await externalRequest()).toHaveBeenCalledWith(true);
  expect(showBrowserDialog).not.toHaveBeenCalled();
  await externalRequest('mailto:hello@example.com');
  expect(showBrowserDialog).toHaveBeenCalledTimes(1);
});

it('ignores legacy blanket external approvals but respects existing blocks', async () => {
  (getSiteSettings as jest.Mock).mockReturnValue({ permissions: { openExternal: 'allow' } });
  (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 1, checkboxChecked: false });
  expect(await externalRequest()).toHaveBeenCalledWith(true);
  expect(showBrowserDialog).toHaveBeenCalledTimes(1);
  expect(updateSiteSettings).not.toHaveBeenCalled();
  (getSiteSettings as jest.Mock).mockReturnValue({ permissions: { openExternal: 'block' } });
  expect(await externalRequest()).toHaveBeenCalledWith(false);
  expect(showBrowserDialog).toHaveBeenCalledTimes(1);
});

it.each(['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,bad', 'invalid URL'])('does not launch unsafe or invalid external URL %s', async (url) => {
  expect(await externalRequest(url)).toHaveBeenCalledWith(false);
  expect(showBrowserDialog).not.toHaveBeenCalled();
});

it('aborts the dialog when its requesting document is replaced', async () => {
  const request = pendingRequest();
  const signal = (showBrowserDialog as jest.Mock).mock.calls[0][1].signal;
  expect(signal.aborted).toBe(false);
  request.requester.emit('did-start-navigation', {}, 'https://other.example', false);
  expect(signal.aborted).toBe(true);
  request.answer({ response: 1, checkboxChecked: true });
  await request.pending;
  expect(updateSiteSettings).not.toHaveBeenCalled();
});

it.each([false, true])('coalesces identical pending permissions into one prompt and one saved decision (allow=%s)', async (allow) => {
  const first = pendingRequest();
  const callback = jest.fn();
  const second = websitePermissionHandler({} as any, 'profile')(first.requester as any, 'geolocation', callback,
    { requestingUrl: 'https://example.com/another-path' } as any);
  expect(showBrowserDialog).toHaveBeenCalledTimes(1);
  expect(first.requester.listenerCount('did-start-navigation')).toBe(1);
  first.answer({ response: allow ? 1 : 0, checkboxChecked: true });
  await Promise.all([first.pending, second]);
  expect(first.callback).toHaveBeenCalledTimes(1);
  expect(callback).toHaveBeenCalledTimes(1);
  expect(callback).toHaveBeenCalledWith(allow);
  expect(updateSiteSettings).toHaveBeenCalledTimes(1);
});

it('cancels every duplicate waiter once and clears the review before a new document requests access', async () => {
  const first = pendingRequest();
  const callback = jest.fn();
  const handler = websitePermissionHandler({} as any, 'profile');
  const second = handler(first.requester as any, 'geolocation', callback,
    { requestingUrl: 'https://example.com/path' } as any);
  first.requester.emit('did-start-navigation', {}, 'https://next.example', false);
  expect(callback).toHaveBeenCalledWith(false);
  first.answer({ response: 1, checkboxChecked: true });
  await Promise.all([first.pending, second]);
  expect(first.callback).toHaveBeenCalledTimes(1);
  expect(callback).toHaveBeenCalledTimes(1);
  expect(updateSiteSettings).not.toHaveBeenCalled();
  (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 0 });
  await handler(first.requester as any, 'geolocation', jest.fn(), { requestingUrl: 'https://next.example' } as any);
  expect(showBrowserDialog).toHaveBeenCalledTimes(2);
});

it('keeps distinct protocols, external targets, origins and browser profiles separate', async () => {
  (showBrowserDialog as jest.Mock).mockReturnValue(new Promise(() => {}));
  const requester = Object.assign(new EventEmitter(), { isDestroyed: () => false });
  const requests = [];
  const enqueue = (profile: string, origin: string, target: string) => requests.push(websitePermissionHandler({} as any, profile)(
    requester as any, 'openExternal', jest.fn(), { requestingUrl: origin, externalURL: target } as any));
  enqueue('profile', 'https://example.com', 'hocasa://first');
  enqueue('profile', 'https://example.com', 'hocasa://first');
  expect(showBrowserDialog).toHaveBeenCalledTimes(1);
  enqueue('profile', 'https://example.com', 'hocasa://second');
  enqueue('profile', 'https://example.com', 'mailto:person@example.com');
  enqueue('other-profile', 'https://example.com', 'hocasa://first');
  enqueue('profile', 'https://other.example', 'hocasa://first');
  expect(showBrowserDialog).toHaveBeenCalledTimes(5);
  requester.emit('destroyed');
  // The mocked dialogs deliberately never resolve; cancellation still removes all listeners.
  expect(requester.listenerCount('destroyed')).toBe(0);
});

it('shares dialog failure with all duplicate requests without keeping a pending review', async () => {
  let reject!: (reason: Error) => void;
  (showBrowserDialog as jest.Mock).mockReturnValue(new Promise((_resolve, fail) => { reject = fail; }));
  const requester = Object.assign(new EventEmitter(), { isDestroyed: () => false });
  const callbacks = [jest.fn(), jest.fn()];
  const handler = websitePermissionHandler({} as any, 'profile');
  const requests = callbacks.map(callback => handler(requester as any, 'geolocation', callback, { requestingUrl: 'https://example.com' } as any));
  reject(new Error('Dialog closed'));
  await Promise.all(requests);
  expect(callbacks.every(callback => callback.mock.calls.length === 1 && callback.mock.calls[0][0] === false)).toBe(true);
  expect(requester.listenerCount('destroyed')).toBe(0);
  (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 0 });
  await handler(requester as any, 'geolocation', jest.fn(), { requestingUrl: 'https://example.com' } as any);
  expect(showBrowserDialog).toHaveBeenCalledTimes(2);
});

describe('Mac website capture permissions', () => {
  const platform = process.platform;
  const host = { isDestroyed: () => false } as Electron.BrowserWindow;
  const origin = 'https://meet.example';
  const request = (types: string[]) => {
    const web = Object.assign(new EventEmitter(), { isDestroyed: () => false }) as unknown as Electron.WebContents;
    const callback = jest.fn();
    const done = websitePermissionHandler(host, 'test')(web, 'media', callback,
      { requestingUrl: origin, securityOrigin: origin, isMainFrame: true, mediaTypes: types } as any);
    return { web, callback, done };
  };
  beforeEach(() => {
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    (systemPreferences.getMediaAccessStatus as jest.Mock).mockReturnValue('not-determined');
    (systemPreferences.askForMediaAccess as jest.Mock).mockResolvedValue(true);
    (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 1 });
  });
  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: platform });
    (systemPreferences.getMediaAccessStatus as jest.Mock).mockReturnValue('granted');
  });
  it('asks for both devices after site consent and survives unrelated iframe navigation', async () => {
    const { web, callback, done } = request(['audio','video']);
    web.emit('did-start-navigation', { isMainFrame: false }, origin, false);
    await done;
    expect(callback).toHaveBeenCalledWith(true);
    expect((systemPreferences.askForMediaAccess as jest.Mock).mock.calls).toEqual([['microphone'], ['camera']]);
    (systemPreferences.getMediaAccessStatus as jest.Mock).mockReturnValue('granted');
    const allowed = () => websitePermissionCheckHandler('test')(web, 'media', origin, { isMainFrame: true, mediaType: 'video' });
    web.emit('did-start-navigation', { isMainFrame: false }, origin, false);
    expect(allowed()).toBe(true);
    web.emit('did-start-navigation', { isMainFrame: true }, origin, false);
    expect(allowed()).toBe(false);
  });
  it('checks macOS even for a saved site grant, and opens settings only by choice', async () => {
    (getSiteSettings as jest.Mock).mockReturnValue({ permissions: { camera: 'allow' } });
    (systemPreferences.getMediaAccessStatus as jest.Mock).mockReturnValue('denied');
    (showBrowserDialog as jest.Mock).mockResolvedValueOnce({ response: 0 });
    const denied = request(['video']);
    await denied.done;
    expect(denied.callback).toHaveBeenCalledWith(false);
    expect(shell.openExternal).not.toHaveBeenCalled();
    await request(['video']).done;
    expect(shell.openExternal).toHaveBeenCalledWith('x-apple.systempreferences:com.apple.preference.security?Privacy_Camera');
    expect(updateSiteSettings).not.toHaveBeenCalled();
  });
  it('does not prompt macOS after a site denial', async () => {
    (showBrowserDialog as jest.Mock).mockResolvedValueOnce({ response: 0 });
    const result = request(['video']);
    await result.done;
    expect(result.callback).toHaveBeenCalledWith(false);
    expect(systemPreferences.askForMediaAccess).not.toHaveBeenCalled();
  });
  it('cancels a pending OS decision on top-level navigation without granting the next device', async () => {
    (getSiteSettings as jest.Mock).mockReturnValue({permissions:{media:'allow'}});
    let resolve!: (allowed: boolean) => void;
    (systemPreferences.askForMediaAccess as jest.Mock).mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const { web, callback, done } = request(['video','audio']);
    web.emit('did-start-navigation', { isMainFrame: true }, origin, false);
    resolve(true);
    await done;
    expect(callback.mock.calls).toEqual([[false]]);
    expect(systemPreferences.askForMediaAccess).toHaveBeenCalledTimes(1);
    expect(updateSiteSettings).not.toHaveBeenCalled();
  });
});
