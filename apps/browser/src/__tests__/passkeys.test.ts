import { EventEmitter } from 'events';
import { app, BrowserWindow, dialog, webContents } from 'electron';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  configureBrowserPasskeys,
  configureLocalPasskeys,
  hideUnsupportedExtensionPasskeys,
  LOCAL_PASSKEY_ACCESS_GROUP,
  registerPasskeySession,
  releasePasskeyFailure,
  selectPasskeyAccount,
  selectPasskeyAuthenticator,
  showPasskeyFailure,
} from '../main/passkeys';

jest.mock('../main/dialogs', () => ({ showBrowserDialog: jest.fn() }));
jest.mock('../main/extensions', () => ({ bitwardenPasskeyAction: jest.fn() }));

jest.mock('../main/phonePasskeys', () => ({
  ...jest.requireActual('../main/phonePasskeys/webauthn'),
  phonePasskeysAvailable: jest.fn(() => false),
  readPhoneRequest: jest.fn((request) => request),
  usePhonePasskey: jest.fn(),
}));
jest.mock('../main/websiteCertificates', () => ({
  certificateErrorFor: jest.fn(),
}));

jest.mock('child_process', () => ({ execFile: jest.fn() }));

jest.mock('electron', () => ({
  app: { configureWebAuthn: jest.fn(), getPath: () => require('os').tmpdir() },
  BrowserWindow: { fromWebContents: jest.fn(), getAllWindows: jest.fn() },
  dialog: { showMessageBox: jest.fn() },
  webContents: { fromFrame: jest.fn() },
}));

const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
afterEach(() => {
  Object.defineProperty(process, 'platform', platform);
  delete (app as any).isBrowserPasskeySupported;
  delete (app as any).isPackaged;
  jest.clearAllMocks();
});

it('enables device-local passkeys only for the signed Kudium keychain group', async () => {
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  (app as any).isPackaged = true;
  (execFile as unknown as jest.Mock).mockImplementation(
    (_file, _args, _options, callback) => {
      callback(
        null,
        `<plist><dict><key>keychain-access-groups</key><array><string>${LOCAL_PASSKEY_ACCESS_GROUP}</string></array></dict></plist>`,
        'TeamIdentifier=79VCL28M9P\n',
      );
    },
  );
  expect(await configureLocalPasskeys()).toBe(true);
  expect(app.configureWebAuthn).toHaveBeenCalledWith({
    touchID: {
      keychainAccessGroup: LOCAL_PASSKEY_ACCESS_GROUP,
      promptReason: 'use a passkey for $1',
    },
  });
  expect(execFile).toHaveBeenCalledWith(
    '/usr/bin/codesign',
    expect.arrayContaining([process.execPath]),
    expect.objectContaining({ timeout: 1000, maxBuffer: 65536 }),
    expect.any(Function),
  );
});

it('keeps browser startup available if native authenticator configuration fails', async () => {
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  (app as any).isPackaged = true;
  (execFile as unknown as jest.Mock).mockImplementation(
    (_file, _args, _options, callback) => {
      callback(
        null,
        `<key>keychain-access-groups</key><array><string>${LOCAL_PASSKEY_ACCESS_GROUP}</string></array>`,
        'TeamIdentifier=79VCL28M9P\n',
      );
    },
  );
  (app.configureWebAuthn as jest.Mock).mockImplementationOnce(() => {
    throw new Error('Unavailable');
  });
  await expect(configureLocalPasskeys()).resolves.toBe(false);
});

it.each([
  'wrong team',
  'missing group',
  'group outside entitlement',
  'probe failure',
])('does not advertise local passkeys with %s', async (failure) => {
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  (app as any).isPackaged = true;
  (execFile as unknown as jest.Mock).mockImplementation(
    (_file, _args, _options, callback) => {
      const group = `<string>${LOCAL_PASSKEY_ACCESS_GROUP}</string>`;
      callback(
        failure === 'probe failure' ? new Error('timeout') : null,
        failure === 'group outside entitlement'
          ? `<key>unrelated</key><array>${group}</array>`
          : `<key>keychain-access-groups</key><array>${failure === 'missing group' ? '' : group}</array>`,
        `TeamIdentifier=${failure === 'wrong team' ? 'OTHER' : '79VCL28M9P'}\n`,
      );
    },
  );
  expect(await configureLocalPasskeys()).toBe(false);
  expect(app.configureWebAuthn).not.toHaveBeenCalled();
});

it.each(['development', 'other platform'])(
  'avoids a signing probe for %s builds',
  async (build) => {
    Object.defineProperty(process, 'platform', {
      value: build === 'development' ? 'darwin' : 'win32',
    });
    (app as any).isPackaged = build !== 'development';
    expect(await configureLocalPasskeys()).toBe(false);
    expect(execFile).not.toHaveBeenCalled();
  },
);

it('keeps local credentials on the main executable without enabling managed browser access', () => {
  const assets = path.join(__dirname, '../../assets');
  const main = fs.readFileSync(
    path.join(assets, 'entitlements.main.mac.plist'),
    'utf8',
  );
  const helpers = fs.readFileSync(
    path.join(assets, 'entitlements.mac.plist'),
    'utf8',
  );
  const config = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8'),
  );
  // Ordinary unsigned builds must not carry profile-backed entitlements.
  expect(config.build.mac.entitlements).toBe('assets/entitlements.mac.plist');
  expect(config.build.mac.entitlementsInherit).toBe(
    'assets/entitlements.mac.plist',
  );
  expect(main).toContain(`<string>${LOCAL_PASSKEY_ACCESS_GROUP}</string>`);
  expect(main).not.toContain(
    'com.apple.developer.web-browser.public-key-credential',
  );
  expect(helpers).not.toContain('keychain-access-groups');
});

it('leaves extension hardware detection to Chromium only on capable Mac runtimes', () => {
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  const supported = jest.fn(() => false);
  const runtime = { ...app, isExtensionWebAuthnSupported: supported };
  expect(hideUnsupportedExtensionPasskeys(app, '45.5.0')).toBe(true);
  expect(hideUnsupportedExtensionPasskeys(runtime, '45.5.0')).toBe(true);
  supported.mockReturnValue(true);
  expect(hideUnsupportedExtensionPasskeys(runtime, '45.5.0')).toBe(false);
  Object.defineProperty(process, 'platform', { value: 'win32' });
  expect(hideUnsupportedExtensionPasskeys(app, '45.5.0')).toBe(false);
});

it('only enables native passkeys with a runtime that verifies browser capability', () => {
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  expect(configureBrowserPasskeys()).toBe(false);
  (app as any).isBrowserPasskeySupported = () => false;
  expect(configureBrowserPasskeys()).toBe(false);
  expect(app.configureWebAuthn).not.toHaveBeenCalled();
  (app as any).isBrowserPasskeySupported = () => true;
  expect(configureBrowserPasskeys()).toBe(true);
  expect(app.configureWebAuthn).toHaveBeenCalledWith({
    platformPasskeys: true,
  });
});

it('does not invoke macOS APIs on other platforms', () => {
  Object.defineProperty(process, 'platform', { value: 'win32' });
  (app as any).isBrowserPasskeySupported = jest.fn(() => true);
  expect(configureBrowserPasskeys()).toBe(false);
  expect((app as any).isBrowserPasskeySupported).not.toHaveBeenCalled();
});

function request() {
  const contents = new EventEmitter();
  const parent = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
  });
  (webContents.fromFrame as jest.Mock).mockReturnValue(contents);
  (BrowserWindow.fromWebContents as jest.Mock).mockReturnValue(parent);
  return {
    contents,
    parent,
    details: {
      relyingPartyId: 'example.com',
      frame: { isDestroyed: () => false } as any,
      accounts: [
        { credentialId: 'first', name: 'alice' },
        { credentialId: 'second', displayName: 'Bob' },
      ],
    },
    callback: jest.fn(),
  };
}

it('maps the selected account to its credential and removes lifecycle listeners', async () => {
  const r = request();
  (dialog.showMessageBox as jest.Mock).mockResolvedValue({ response: 2 });
  await selectPasskeyAccount(r.details, r.callback);
  expect(r.callback.mock.calls).toEqual([['second']]);
  expect(r.contents.listenerCount('did-start-navigation')).toBe(0);
  expect(r.parent.listenerCount('closed')).toBe(0);
});

it('cancels account selection on navigation even if the dialog returns an account', async () => {
  const r = request();
  (dialog.showMessageBox as jest.Mock).mockImplementation(
    async (_parent, options) => {
      r.contents.emit('did-start-navigation');
      expect(options.signal.aborted).toBe(true);
      return { response: 1 };
    },
  );
  await selectPasskeyAccount(r.details, r.callback);
  expect(r.callback.mock.calls).toEqual([[undefined]]);
});

it('cancels once when the picker fails', async () => {
  const r = request();
  (dialog.showMessageBox as jest.Mock).mockRejectedValue(new Error('closed'));
  await expect(selectPasskeyAccount(r.details, r.callback)).rejects.toThrow(
    'closed',
  );
  expect(r.callback.mock.calls).toEqual([[undefined]]);
});

it('cancels selection if the website renderer crashes and releases its listeners', async () => {
  const r = request();
  (dialog.showMessageBox as jest.Mock).mockImplementation(
    async (_parent, options) => {
      r.contents.emit('render-process-gone');
      expect(options.signal.aborted).toBe(true);
      return { response: 1 };
    },
  );
  await selectPasskeyAccount(r.details, r.callback);
  expect(r.callback.mock.calls).toEqual([[undefined]]);
  expect(r.contents.listenerCount('render-process-gone')).toBe(0);
});

it('keeps the picker open for same-document navigation and unrelated subframes', async () => {
  const r = request();
  r.details.frame.frameTreeNodeId = 10;
  (dialog.showMessageBox as jest.Mock).mockImplementation(
    async (_parent, options) => {
      r.contents.emit('did-start-navigation', {
        isSameDocument: true,
        isMainFrame: true,
      });
      r.contents.emit('did-start-navigation', {
        isSameDocument: false,
        isMainFrame: false,
        frame: { frameTreeNodeId: 20 },
      });
      expect(options.signal.aborted).toBe(false);
      return { response: 1 };
    },
  );
  await selectPasskeyAccount(r.details, r.callback);
  expect(r.callback.mock.calls).toEqual([['first']]);
});

it.each(['requesting frame', 'ancestor', 'main page'])(
  'cancels when the %s replaces the requesting document',
  async (target) => {
    const r = request();
    const ancestor = { frameTreeNodeId: 9, parent: null };
    Object.assign(r.details.frame, { frameTreeNodeId: 10, parent: ancestor });
    (dialog.showMessageBox as jest.Mock).mockImplementation(
      async (_parent, options) => {
        r.contents.emit('did-start-navigation', {
          isSameDocument: false,
          isMainFrame: target === 'main page',
          frame: target === 'requesting frame' ? r.details.frame : ancestor,
        });
        expect(options.signal.aborted).toBe(true);
        return { response: 1 };
      },
    );
    await selectPasskeyAccount(r.details, r.callback);
    expect(r.callback.mock.calls).toEqual([[undefined]]);
  },
);

it('cancels requests without an owning frame', async () => {
  const r = request();
  await selectPasskeyAccount({ ...r.details, frame: null }, r.callback);
  expect(r.callback).toHaveBeenCalledTimes(1);
  expect(dialog.showMessageBox).not.toHaveBeenCalled();
});

it('registers each session only once', () => {
  const target = Object.assign(new EventEmitter(), {
    registerPreloadScript: jest.fn(),
  });
  registerPasskeySession(target as any);
  registerPasskeySession(target as any);
  expect(target.registerPreloadScript).toHaveBeenCalledTimes(1);
  expect(target.registerPreloadScript).toHaveBeenCalledWith(
    expect.objectContaining({
      type: 'frame',
      matches: expect.arrayContaining(['https://*/*']),
    }),
  );
  expect(target.listenerCount('select-webauthn-account')).toBe(1);
  expect(target.listenerCount('select-webauthn-authenticator')).toBe(1);
});

it('offers only the authenticators provided by Chromium and maps the selected provider', async () => {
  const r = request();
  (dialog.showMessageBox as jest.Mock).mockResolvedValue({ response: 1 });
  await selectPasskeyAuthenticator(
    { ...r.details, authenticators: ['touchID', 'platformPasskeys'] },
    r.callback,
  );
  expect(dialog.showMessageBox).toHaveBeenCalledWith(
    r.parent,
    expect.objectContaining({
      buttons: ['Cancel', 'This Mac', 'iCloud and password managers'],
    }),
  );
  expect(r.callback.mock.calls).toEqual([['touchID']]);
});

it('cancels provider selection on navigation and cleans up the same lifecycle listeners', async () => {
  const r = request();
  (dialog.showMessageBox as jest.Mock).mockImplementation(async () => {
    r.contents.emit('did-start-navigation');
    return { response: 1 };
  });
  await selectPasskeyAuthenticator(
    { ...r.details, authenticators: ['touchID', 'platformPasskeys'] },
    r.callback,
  );
  expect(r.callback.mock.calls).toEqual([[undefined]]);
  expect(r.contents.listenerCount('did-start-navigation')).toBe(0);
});

it('cancels unknown provider choices without showing a picker', async () => {
  const r = request();
  await selectPasskeyAuthenticator(
    { ...r.details, authenticators: ['unrecognized'] },
    r.callback,
  );
  expect(r.callback.mock.calls).toEqual([[undefined]]);
  expect(dialog.showMessageBox).not.toHaveBeenCalled();
});

function failureRequest() {
  const r = request();
  Object.assign(r.parent, { isFocused: () => true });
  Object.assign(r.contents, {
    mainFrame: r.details.frame,
    isFocused: () => true,
    isDestroyed: () => false,
    getURL: () => 'https://github.com/login',
  });
  return {
    ...r,
    event: { sender: r.contents, senderFrame: r.details.frame } as any,
  };
}

const refusal = (extra = {}) => ({
  id: 1,
  operation: 'get',
  error: 'NotAllowedError',
  hold: true,
  ...extra,
});
const dialogs = () => require('../main/dialogs').showBrowserDialog as jest.Mock;
const provider = () =>
  require('../main/extensions').bitwardenPasskeyAction as jest.Mock;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
beforeEach(() => {
  dialogs().mockReset();
  provider().mockReset();
});

it('explains native failures and opens a provider only after the user chooses it', async () => {
  const r = failureRequest();
  const open = jest.fn();
  provider().mockReturnValue({ label: 'Open Bitwarden', open });
  dialogs().mockImplementation(async (_owner: any, options: any) => {
    expect(open).not.toHaveBeenCalled();
    expect(options.eyebrow).toBe('github.com');
    expect(options.message).toBe('No passkey available');
    expect(options.detail).not.toMatch(/iCloud|WebAuthn|timed out|Excluded/);
    return { response: 1 };
  });
  await showPasskeyFailure(r.event, refusal());
  expect(open).toHaveBeenCalledTimes(1);
  expect(r.contents.listenerCount('did-start-navigation')).toBe(0);
});

it('mentions excluded domains only when Bitwarden is available here', async () => {
  dialogs().mockResolvedValue({ response: 0 });
  await showPasskeyFailure(failureRequest().event, refusal({ detached: true }));
  expect(dialogs().mock.calls[0][1].detail).not.toContain('Bitwarden');
  provider().mockReturnValue({ label: 'Open Bitwarden', open: jest.fn() });
  await showPasskeyFailure(failureRequest().event, refusal({ detached: true }));
  expect(dialogs().mock.calls[1][1].detail).toContain('Excluded domains');
});

it.each([
  'subframe',
  'untrusted scheme',
  'unknown error',
  'missing request',
  'background error',
])('ignores %s failure reports', async (kind) => {
  const r = failureRequest();
  let report: any = refusal();
  if (kind === 'subframe') r.event.senderFrame = {};
  if (kind === 'untrusted scheme')
    (r.contents as any).getURL = () => 'chrome-extension://example/popup.html';
  if (kind === 'unknown error') report.error = 'invented';
  if (kind === 'missing request') delete report.id;
  if (kind === 'background error') {
    report = refusal({ hold: false, error: 'SecurityError' });
    (r.contents as any).isFocused = () => false;
  }
  await showPasskeyFailure(r.event, report);
  expect(dialogs()).not.toHaveBeenCalled();
});

it('waits for the browser window before asking about a held request', async () => {
  const r = failureRequest();
  let focused = false;
  (r.parent as any).isFocused = () => focused;
  dialogs().mockResolvedValue({ response: 0 });
  const request = showPasskeyFailure(r.event, refusal());
  await settle();
  expect(dialogs()).not.toHaveBeenCalled();
  focused = true;
  r.parent.emit('focus');
  await request;
  expect(dialogs()).toHaveBeenCalledTimes(1);
});

it('cancels stale feedback and never opens a vault after navigation', async () => {
  const r = failureRequest();
  const open = jest.fn();
  provider().mockReturnValue({ label: 'Open Bitwarden', open });
  dialogs().mockImplementation(async (_owner: any, options: any) => {
    r.contents.emit(
      'did-start-navigation',
      {},
      'https://other.test/',
      false,
      true,
    );
    expect(options.signal.aborted).toBe(true);
    return { response: 1 };
  });
  const released = jest.fn();
  const request = showPasskeyFailure(r.event, refusal()).then(released);
  await settle();
  expect(open).not.toHaveBeenCalled();
  // The outgoing page must not receive its error and redirect over this load.
  expect(released).not.toHaveBeenCalled();
  r.contents.emit('did-stop-loading');
  await request;
  expect(r.contents.listenerCount('destroyed')).toBe(0);
});

it('closes the sheet when the website stops its request', async () => {
  const r = failureRequest();
  dialogs().mockImplementation(
    (_owner: any, options: any) =>
      new Promise((resolve) => {
        options.signal.addEventListener('abort', () =>
          resolve({ response: 0 }),
        );
      }),
  );
  const request = showPasskeyFailure(r.event, refusal());
  await settle();
  releasePasskeyFailure(r.contents as any, 2);
  releasePasskeyFailure(r.contents as any, 1);
  await request;
  expect(r.contents.listenerCount('did-start-navigation')).toBe(0);
});

it('shares one sheet between overlapping requests', async () => {
  const r = failureRequest();
  let finish!: (value: any) => void;
  dialogs().mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const first = showPasskeyFailure(r.event, refusal());
  const second = showPasskeyFailure(r.event, refusal({ id: 2 }));
  await settle();
  expect(dialogs()).toHaveBeenCalledTimes(1);
  finish({ response: 0 });
  await Promise.all([first, second]);
});

it('stops a website that retries by itself after the user answered', async () => {
  const r = failureRequest();
  dialogs().mockResolvedValue({ response: 0 });
  await showPasskeyFailure(r.event, refusal());
  const done = jest.fn();
  const retry = showPasskeyFailure(r.event, refusal({ id: 2 })).then(done);
  await settle();
  expect(dialogs()).toHaveBeenCalledTimes(1);
  expect(done).not.toHaveBeenCalled();
  // The user acts on the page, so its next request is theirs again.
  r.contents.emit('before-mouse-event', {}, { type: 'mouseMove' });
  r.contents.emit('before-mouse-event', {}, { type: 'mouseDown' });
  expect(r.contents.listenerCount('before-mouse-event')).toBe(0);
  await showPasskeyFailure(r.event, refusal({ id: 3 }));
  expect(dialogs()).toHaveBeenCalledTimes(2);
  releasePasskeyFailure(r.contents as any, 2);
  await retry;
});

it('does not release a quiet retry into a page the user is leaving', async () => {
  const r = failureRequest();
  dialogs().mockResolvedValue({ response: 0 });
  await showPasskeyFailure(r.event, refusal());
  const released = jest.fn();
  const retry = showPasskeyFailure(r.event, refusal({ id: 2 })).then(released);
  r.contents.emit('did-start-navigation', {
    isSameDocument: false,
    isMainFrame: true,
  });
  await settle();
  expect(released).not.toHaveBeenCalled();
  r.contents.emit('did-stop-loading');
  await retry;
});

it('shows a useful error when the selected provider action fails', async () => {
  const r = failureRequest();
  provider().mockReturnValue({
    label: 'Open Bitwarden',
    open: jest.fn().mockRejectedValue(new Error('group locked')),
  });
  dialogs()
    .mockResolvedValueOnce({ response: 1 })
    .mockResolvedValueOnce({ response: 0 });
  await showPasskeyFailure(r.event, refusal());
  expect(dialogs()).toHaveBeenLastCalledWith(
    r.parent,
    expect.objectContaining({ message: 'Bitwarden could not be opened' }),
  );
});

describe('phone passkeys', () => {
  const phones = () => jest.requireMock('../main/phonePasskeys');
  const certificates = () => jest.requireMock('../main/websiteCertificates');
  const credential = { id: 'AQ' };
  beforeEach(() => {
    phones().phonePasskeysAvailable.mockReturnValue(true);
    phones().usePhonePasskey.mockReset();
    certificates().certificateErrorFor.mockReturnValue(undefined);
  });
  afterEach(() => phones().phonePasskeysAvailable.mockReturnValue(false));

  it('offers QR sign-in without looking up a vault or starting Bluetooth early', async () => {
    const r = failureRequest();
    const request = { operation: 'get' };
    dialogs().mockImplementation(async (_owner: any, options: any) => {
      expect(phones().usePhonePasskey).not.toHaveBeenCalled();
      expect(options.buttons).toEqual(['Cancel', 'Security key', 'Scan QR Code']);
      return { response: 2 };
    });
    phones().usePhonePasskey.mockResolvedValue({ credential });
    expect(await showPasskeyFailure(r.event, refusal({ choose: true, request }))).toEqual({ credential });
    expect(provider()).not.toHaveBeenCalled();
    expect(phones().usePhonePasskey).toHaveBeenCalledTimes(1);
  });

  it('leaves certificate errors to Chromium without a QR sheet', async () => {
    const r = failureRequest();
    certificates().certificateErrorFor.mockReturnValue('ERR_CERT_INVALID');
    expect(await showPasskeyFailure(r.event, refusal({ choose: true, request: {} }))).toBe('native');
    expect(dialogs()).not.toHaveBeenCalled();
    expect(phones().usePhonePasskey).not.toHaveBeenCalled();
  });

  it('returns the phone answer only after the user chooses the phone', async () => {
    const r = failureRequest();
    provider().mockReturnValue({ label: 'Open Bitwarden', open: jest.fn() });
    dialogs().mockImplementation(async (_owner: any, options: any) => {
      expect(phones().usePhonePasskey).not.toHaveBeenCalled();
      expect(options.buttons).toEqual([
        'Done',
        'Open Bitwarden',
        'Use your phone',
      ]);
      expect(options.secondary).toEqual([1]);
      return { response: 2 };
    });
    phones().usePhonePasskey.mockResolvedValue({ credential });
    const request = { operation: 'get' };
    expect(await showPasskeyFailure(r.event, refusal({ request }))).toEqual({
      credential,
    });
    expect(phones().usePhonePasskey).toHaveBeenCalledWith(
      r.parent,
      request,
      'https://github.com',
      expect.any(AbortSignal),
    );
  });

  it('does not return an answer to a page that has navigated away', async () => {
    const r = failureRequest();
    dialogs().mockResolvedValue({ response: 1 });
    phones().usePhonePasskey.mockImplementation(
      async (_o: any, _r: any, _u: any, signal: AbortSignal) => {
        r.contents.emit('did-start-navigation', { isMainFrame: true });
        expect(signal.aborted).toBe(true);
        setTimeout(() => r.contents.emit('did-stop-loading'));
        return { credential };
      },
    );
    expect(
      await showPasskeyFailure(r.event, refusal({ request: {} })),
    ).toBeUndefined();
  });

  it('never offers a phone on a page with a certificate error', async () => {
    const r = failureRequest();
    certificates().certificateErrorFor.mockReturnValue('ERR_CERT_INVALID');
    dialogs().mockResolvedValue({ response: 1 });
    await showPasskeyFailure(r.event, refusal({ request: {} }));
    expect(dialogs().mock.calls[0][1].buttons).toEqual(['Done']);
    expect(phones().usePhonePasskey).not.toHaveBeenCalled();
  });
});
