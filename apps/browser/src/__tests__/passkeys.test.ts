import { EventEmitter } from 'events';
import { app, BrowserWindow, dialog, webContents } from 'electron';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  configureBrowserPasskeys,
  configureLocalPasskeys,
  LOCAL_PASSKEY_ACCESS_GROUP,
  registerPasskeySession,
  selectPasskeyAccount,
  selectPasskeyAuthenticator,
  showPasskeyFailure,
} from '../main/passkeys';

jest.mock('../main/dialogs', () => ({ showBrowserDialog: jest.fn() }));
jest.mock('../main/extensions', () => ({ bitwardenPasskeyAction: jest.fn() }));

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

it('explains native failures and opens a provider only after the user chooses it', async () => {
  const { showBrowserDialog } = require('../main/dialogs');
  const { bitwardenPasskeyAction } = require('../main/extensions');
  const r = failureRequest();
  const open = jest.fn();
  bitwardenPasskeyAction.mockReturnValue({ label: 'Open Bitwarden', open });
  showBrowserDialog.mockImplementation(async (_owner: any, options: any) => {
    expect(open).not.toHaveBeenCalled();
    expect(options.eyebrow).toBe('github.com');
    expect(options.message).toBe('No passkey available');
    expect(options.detail).not.toMatch(/iCloud|WebAuthn|timed out/);
    return { response: 1 };
  });
  await showPasskeyFailure(r.event, {
    operation: 'get',
    error: 'NotAllowedError',
  });
  expect(open).toHaveBeenCalledTimes(1);
  expect(r.contents.listenerCount('did-start-navigation')).toBe(0);
});

it.each(['background', 'subframe', 'untrusted scheme', 'unknown error'])(
  'ignores %s failure reports',
  async (kind) => {
    const { showBrowserDialog } = require('../main/dialogs');
    const r = failureRequest();
    const report = { operation: 'get', error: 'NotAllowedError' };
    if (kind === 'background') (r.contents as any).isFocused = () => false;
    if (kind === 'subframe') r.event.senderFrame = {};
    if (kind === 'untrusted scheme')
      (r.contents as any).getURL = () =>
        'chrome-extension://example/popup.html';
    if (kind === 'unknown error') report.error = 'invented';
    await showPasskeyFailure(r.event, report);
    expect(showBrowserDialog).not.toHaveBeenCalled();
  },
);

it('cancels stale feedback and never opens a vault after navigation', async () => {
  const { showBrowserDialog } = require('../main/dialogs');
  const { bitwardenPasskeyAction } = require('../main/extensions');
  const r = failureRequest();
  const open = jest.fn();
  bitwardenPasskeyAction.mockReturnValue({ label: 'Open Bitwarden', open });
  showBrowserDialog.mockImplementation(async (_owner: any, options: any) => {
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
  await showPasskeyFailure(r.event, {
    operation: 'get',
    error: 'NotAllowedError',
  });
  expect(open).not.toHaveBeenCalled();
});

it('bounds duplicate failure reports while the feedback sheet remains open', async () => {
  const { showBrowserDialog } = require('../main/dialogs');
  const r = failureRequest();
  let finish!: (value: any) => void;
  showBrowserDialog.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const first = showPasskeyFailure(r.event, {
    operation: 'get',
    error: 'NotAllowedError',
  });
  await showPasskeyFailure(r.event, {
    operation: 'get',
    error: 'NotAllowedError',
  });
  expect(showBrowserDialog).toHaveBeenCalledTimes(1);
  finish({ response: 0 });
  await first;
});


it('shows a useful error when the selected provider action fails', async () => {
  const { showBrowserDialog } = require('../main/dialogs');
  const { bitwardenPasskeyAction } = require('../main/extensions');
  const r = failureRequest();
  bitwardenPasskeyAction.mockReturnValue({ label: 'Open Bitwarden', open: jest.fn().mockRejectedValue(new Error('group locked')) });
  showBrowserDialog.mockResolvedValueOnce({ response: 1 }).mockResolvedValueOnce({ response: 0 });
  await showPasskeyFailure(r.event, { operation: 'get', error: 'NotAllowedError' });
  expect(showBrowserDialog).toHaveBeenLastCalledWith(r.parent, expect.objectContaining({ message: 'Bitwarden could not be opened' }));
});
