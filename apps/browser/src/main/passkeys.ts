import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  session,
  webContents,
} from 'electron';
import type { Session, SelectWebauthnAccountDetails } from 'electron';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  adaptPasskeyRequests,
  passkeyFailureMessage,
} from '../browser/passkeyFeedback';
import { showBrowserDialog } from './dialogs';
import { bitwardenPasskeyAction } from './extensions';
import {
  phonePasskeysAvailable,
  readPhoneRequest,
  usePhonePasskey,
  type PhoneResult,
} from './phonePasskeys';
import { certificateErrorFor } from './websiteCertificates';

export const LOCAL_PASSKEY_ACCESS_GROUP =
  '79VCL28M9P.com.kudium.kudiumbrowser.webauthn';

/** Read only the running executable's signing metadata, never Keychain values. */
export async function configureLocalPasskeys(): Promise<boolean> {
  if (process.platform !== 'darwin' || !app.isPackaged) return false;
  const authorized = await new Promise<boolean>((resolve) => {
    execFile(
      '/usr/bin/codesign',
      ['-d', '--verbose=4', '--entitlements', ':-', process.execPath],
      { encoding: 'utf8', timeout: 1000, maxBuffer: 65536 },
      (error, xml, metadata) => {
        if (error || !/^TeamIdentifier=79VCL28M9P$/m.test(metadata)) {
          resolve(false);
          return;
        }
        const groups = xml.match(
          /<key>keychain-access-groups<\/key>\s*<array>([\s\S]*?)<\/array>/,
        )?.[1];
        resolve(
          !!groups?.includes(`<string>${LOCAL_PASSKEY_ACCESS_GROUP}</string>`),
        );
      },
    );
  });
  if (!authorized) return false;
  try {
    app.configureWebAuthn({
      touchID: {
        keychainAccessGroup: LOCAL_PASSKEY_ACCESS_GROUP,
        promptReason: 'use a passkey for $1',
      },
    });
    return true;
  } catch {
    // An unavailable authenticator must never prevent the browser opening.
    return false;
  }
}

type BrowserPasskeyApp = typeof app & {
  isBrowserPasskeySupported?: () => boolean;
  isExtensionWebAuthnSupported?: () => boolean;
};

/** Only the patched runtime exposes the browser API, not Associated Domains. */
export function configureBrowserPasskeys(): boolean {
  if (process.platform !== 'darwin') return false;
  const supported = (app as BrowserPasskeyApp).isBrowserPasskeySupported;
  if (!supported || !supported.call(app)) return false;
  app.configureWebAuthn({ platformPasskeys: true });
  return true;
}

const registered = new WeakSet<Session>();
let feedbackPreload: string | undefined;
let platformAvailable = false;
type PasskeyResponse = PhoneResult | 'native' | undefined;
const feedbackRequests = new WeakMap<Electron.WebContents, number>();
const feedbackPending = new WeakMap<Electron.WebContents, Promise<unknown>>();
const PHONE_TIMEOUT = 5 * 60_000;
const pickerCancelled = new WeakMap<Electron.WebContents, number>();
const held = new WeakMap<Electron.WebContents, Map<number, AbortController>>();
const answered = new WeakMap<
  Electron.WebContents,
  { origin: string; at: number }
>();
const IMMEDIATE_ERRORS = [
  'NotSupportedError',
  'OperationError',
  'UnknownError',
  'SecurityError',
  'InvalidStateError',
];

// A runtime feature test distinguishes patched and stock builds of the same
// Electron version. Chromium remains responsible for hardware availability.
export function hideUnsupportedExtensionPasskeys(
  runtime: BrowserPasskeyApp = app,
  version = process.versions.electron,
) {
  return (
    process.platform === 'darwin' &&
    /^45\./.test(version) &&
    runtime.isExtensionWebAuthnSupported?.() !== true
  );
}

/** Separate session preload also covers private profiles and site popups. */
function passkeyFeedbackPreload() {
  if (feedbackPreload) return feedbackPreload;
  feedbackPreload = path.join(
    app.getPath('userData'),
    'passkey-feedback-preload.cjs',
  );
  fs.mkdirSync(path.dirname(feedbackPreload), { recursive: true });
  // The bridge functions stay in the adapter's closure. Pages never see them.
  fs.writeFileSync(
    feedbackPreload,
    `
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'chrome-extension:') {
  // Electron 45 reports Mac hardware availability even though Chromium rejects
  // extension origins at registration. Never intercept create/get or change RP IDs.
  if (${JSON.stringify(hideUnsupportedExtensionPasskeys())}) {
    contextBridge.executeInMainWorld({ func: () => {
      const api = globalThis.PublicKeyCredential;
      if (!api?.isUserVerifyingPlatformAuthenticatorAvailable) return;
      api.isUserVerifyingPlatformAuthenticatorAvailable = async () => false;
      const capabilities = api.getClientCapabilities;
      if (capabilities) api.getClientCapabilities = async () => ({
        ...await capabilities.call(api),
        userVerifyingPlatformAuthenticator: false,
        passkeyPlatformAuthenticator: false,
      });
    } });
  }
} else if (window === window.top && globalThis.isSecureContext) {
  try {
    contextBridge.executeInMainWorld({
      func: ${adaptPasskeyRequests.toString()},
      args: [
        report => ipcRenderer.invoke('passkey-failure', report),
        id => ipcRenderer.send('passkey-release', id),
        ${JSON.stringify(process.platform === 'win32' ? 'system' : phonePasskeysAvailable() ? 'kudium' : 'none')},
      ],
    });
  } catch {}
}
`,
  );
  return feedbackPreload;
}

function owningWindow(contents: Electron.WebContents) {
  return (
    BrowserWindow.fromWebContents(contents) ||
    BrowserWindow.getAllWindows().find((window) =>
      window.contentView.children.some(
        (view) => 'webContents' in view && view.webContents === contents,
      ),
    )
  );
}

function aborted(signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener('abort', () => resolve(), { once: true });
  });
}

/**
 * A website that retries by itself after the user has answered must not stack
 * sheets. Its next request waits quietly until the user acts on the page.
 */
function rememberAnswer(contents: Electron.WebContents, origin: string) {
  if (contents.isDestroyed()) return;
  const known = answered.has(contents);
  answered.set(contents, { origin, at: Date.now() });
  if (known) return;
  const clear = () => {
    answered.delete(contents);
    contents.removeListener('before-mouse-event', mouse);
    contents.removeListener('before-input-event', key);
  };
  const mouse = (_event: unknown, input: { type: string }) => {
    if (input.type === 'mouseDown') clear();
  };
  const key = (_event: unknown, input: { type: string }) => {
    if (input.type === 'keyDown') clear();
  };
  contents.on('before-mouse-event', mouse);
  contents.on('before-input-event', key);
}

/** The website stopped waiting, so its sheet must not outlive the request. */
export function releasePasskeyFailure(
  contents: Electron.WebContents,
  id: unknown,
) {
  if (typeof id === 'number') held.get(contents)?.get(id)?.abort();
}

/**
 * Reports are untrusted metadata, never authority to install or open a vault.
 * For a held request, resolving with nothing lets the website receive its
 * original error. Only the user's choice on the sheet involves a phone.
 */
export async function showPasskeyFailure(
  event: Pick<Electron.IpcMainInvokeEvent, 'sender' | 'senderFrame'>,
  report: unknown,
): Promise<PasskeyResponse> {
  const contents = event.sender;
  const frame = event.senderFrame;
  if (
    !report ||
    typeof report !== 'object' ||
    contents.isDestroyed() ||
    !frame ||
    frame !== contents.mainFrame
  )
    return undefined;
  const {
    id,
    operation,
    error,
    hold,
    remote,
    detached,
    timeout,
    roaming,
    choose,
    request,
  } = report as Record<string, unknown>;
  const holding = hold === true;
  if (
    (operation !== 'get' && operation !== 'create') ||
    typeof error !== 'string' ||
    (holding
      ? error !== 'NotAllowedError' || !Number.isSafeInteger(id)
      : !IMMEDIATE_ERRORS.includes(error))
  )
    return undefined;
  const url = contents.getURL();
  let origin: string;
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== 'https:' &&
      !(
        parsed.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
      )
    )
      return undefined;
    origin = parsed.origin;
  } catch {
    return undefined;
  }
  const now = Date.now();
  // Cancelling our own account or provider picker is already an answer.
  if (now - (pickerCancelled.get(contents) || 0) < 3000) return undefined;
  const owner = owningWindow(contents);
  if (!owner || owner.isDestroyed()) return undefined;
  if (
    !holding &&
    (feedbackPending.has(contents) ||
      now - (feedbackRequests.get(contents) || 0) < 3000 ||
      !contents.isFocused() ||
      !owner.isFocused())
  )
    return undefined;

  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort();
  let leaving = false;
  const navigate = (
    details: { isSameDocument?: boolean; isMainFrame?: boolean } | undefined,
    _url: string,
    sameDocument: boolean,
    mainFrame: boolean,
  ) => {
    if (
      !(details?.isSameDocument ?? sameDocument) &&
      (details?.isMainFrame ?? mainFrame)
    ) {
      leaving = true;
      cancel();
    }
  };
  contents.on('did-start-navigation', navigate as any);
  contents.once('destroyed', cancel);
  contents.once('render-process-gone', cancel);
  owner.once('closed', cancel);
  let requests = held.get(contents);
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (holding) {
    if (!requests) held.set(contents, (requests = new Map()));
    requests.set(id as number, controller);
    // The same bounds Chromium applies to a website's requested timeout.
    const limit =
      typeof timeout === 'number' && Number.isFinite(timeout)
        ? Math.min(Math.max(timeout, 30_000), 600_000)
        : 300_000;
    timer = setTimeout(cancel, limit);
  }
  try {
    if (holding) {
      const previous = answered.get(contents);
      if (previous?.origin === origin && now - previous.at < 60_000) {
        await aborted(signal);
        return undefined;
      }
      // One sheet per page. An overlapping request shares its answer.
      const current = feedbackPending.get(contents);
      if (current) {
        await Promise.race([current, aborted(signal)]);
        return undefined;
      }
    }
    const sheet = (async (): Promise<PasskeyResponse> => {
      if (!owner.isFocused()) {
        let focused!: () => void;
        const focus = new Promise<void>((resolve) => {
          focused = resolve;
        });
        owner.once('focus', focused);
        await Promise.race([focus, aborted(signal)]);
        owner.removeListener('focus', focused);
      }
      if (signal.aborted) return undefined;
      const signIn = choose === true && holding && operation === 'get';
      const action = signIn ? undefined : bitwardenPasskeyAction(owner, contents);
      // Chromium refuses passkeys on pages with certificate errors. So do we.
      const phone =
        holding &&
        phonePasskeysAvailable() &&
        !certificateErrorFor(contents.session, origin)
          ? readPhoneRequest(request, operation, origin)
          : undefined;
      // Invalid or unsupported requests still receive Chromium's own checks
      // and errors, without exposing a QR code or a competing prompt.
      if (signIn && !phone) return 'native';
      const offerNative = signIn && remote !== true;
      const choosing = roaming === true && !!phone;
      const explanation = passkeyFailureMessage(error, operation, {
        remote: remote === true,
        roaming: choosing,
        phone: !!phone,
        detached: detached === true && !!action,
      });
      const provider = explanation.providerAction ? action : undefined;
      const buttons = [
        choosing || signIn ? 'Cancel' : 'Done',
        ...(offerNative ? [platformAvailable ? 'Mac or security key' : 'Security key'] : []),
        ...(provider ? [provider.label] : []),
        ...(phone ? [signIn ? 'Scan QR Code' : 'Use your phone'] : []),
      ];
      const result = await showBrowserDialog(owner, {
        title: 'Passkey',
        eyebrow: new URL(origin).host,
        message: signIn ? 'Sign in with a passkey' : explanation.message,
        detail: signIn
          ? 'Scan the QR code with the phone or tablet that has your passkey.'
          : explanation.detail,
        buttons,
        ...((offerNative || (provider && phone)) && { secondary: [1] }),
        cancelId: 0,
        defaultId: 0,
        signal,
      });
      const current = () =>
        !signal.aborted &&
        !contents.isDestroyed() &&
        contents.mainFrame === frame &&
        contents.getURL() === url;
      if (!current()) return undefined;
      if (offerNative && result.response === 1) return 'native';
      if (phone && result.response === buttons.length - 1) {
        // Finding and unlocking a phone takes longer than most page timeouts.
        if (timer) clearTimeout(timer);
        timer = setTimeout(cancel, PHONE_TIMEOUT);
        const answer = await usePhonePasskey(owner, phone, origin, signal);
        if (signal.aborted || contents.isDestroyed()) return undefined;
        if (!answer && contents.mainFrame === frame)
          rememberAnswer(contents, origin);
        return contents.mainFrame === frame ? answer : undefined;
      }
      if (holding) rememberAnswer(contents, origin);
      if (!provider || result.response !== 1) return undefined;
      try {
        await provider.open();
      } catch {
        if (current())
          await showBrowserDialog(owner, {
            title: 'Passkey',
            message: 'Bitwarden could not be opened',
            detail:
              'Try the extension button, or review extension access for this group in Settings.',
            buttons: ['Done'],
            signal,
          });
      }
      return undefined;
    })();
    feedbackPending.set(contents, sheet);
    try {
      return await sheet;
    } finally {
      feedbackPending.delete(contents);
      feedbackRequests.set(contents, Date.now());
    }
  } finally {
    if (timer) clearTimeout(timer);
    if (holding) requests?.delete(id as number);
    contents.removeListener('did-start-navigation', navigate as any);
    contents.removeListener('destroyed', cancel);
    contents.removeListener('render-process-gone', cancel);
    owner.removeListener('closed', cancel);
    // Answering a document that is being replaced lets its error handler redirect
    // over the user's navigation. Wait until it is gone, or the load was canceled.
    if (holding && leaving && !contents.isDestroyed())
      await new Promise<void>((resolve) => {
        const done = () => {
          contents.removeListener('did-stop-loading', done);
          contents.removeListener('destroyed', done);
          contents.removeListener('render-process-gone', done);
          resolve();
        };
        contents.once('did-stop-loading', done);
        contents.once('destroyed', done);
        contents.once('render-process-gone', done);
      });
  }
}

/** Chromium has already checked the RP and frame before emitting this event. */
export async function selectPasskeyAccount(
  details: SelectWebauthnAccountDetails,
  callback: (credentialId?: string | null) => void,
) {
  return selectPasskeyChoice(
    details,
    details.accounts.map((account, index) => ({
      id: account.credentialId,
      label: account.displayName || account.name || `Account ${index + 1}`,
    })),
    `Choose an account for ${details.relyingPartyId}`,
    callback,
  );
}

export async function selectPasskeyAuthenticator(
  details: Electron.SessionSelectWebauthnAuthenticatorEventParams,
  callback: (authenticatorName?: string | null) => void,
) {
  const labels: Record<string, string> = {
    touchID: 'This Mac',
    platformPasskeys: 'iCloud and password managers',
  };
  return selectPasskeyChoice(
    details,
    details.authenticators
      .filter((name) => Object.hasOwn(labels, name))
      .map((name) => ({ id: name, label: labels[name] })),
    `Use a passkey for ${details.relyingPartyId}`,
    callback,
  );
}

/** Account and provider selection share the same owner and cancellation path. */
async function selectPasskeyChoice(
  details: Pick<SelectWebauthnAccountDetails, 'frame' | 'relyingPartyId'>,
  choices: Array<{ id: string; label: string }>,
  message: string,
  callback: (id?: string | null) => void,
) {
  const frame = details.frame;
  const contents = frame ? webContents.fromFrame(frame) : undefined;
  const parent = contents && owningWindow(contents);
  if (
    !frame ||
    frame.isDestroyed() ||
    !contents ||
    !parent ||
    parent.isDestroyed()
  ) {
    callback();
    return;
  }

  const controller = new AbortController();
  const cancel = () => controller.abort();
  // A hash change or an unrelated iframe does not replace the requesting
  // document. Cancel when that frame, an ancestor, or the top page navigates.
  const navigating = (
    details: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>,
    _url: string,
    legacySameDocument: boolean,
    legacyMainFrame: boolean,
  ) => {
    if (details?.isSameDocument ?? legacySameDocument) return;
    if (frame.isDestroyed() || (details?.isMainFrame ?? legacyMainFrame)) {
      cancel();
      return;
    }
    const target = details?.frame;
    if (!target) {
      cancel();
      return;
    }
    for (
      let ancestor: Electron.WebFrameMain | null = frame;
      ancestor;
      ancestor = ancestor.parent
    ) {
      if (
        ancestor === target ||
        ancestor.frameTreeNodeId === target.frameTreeNodeId
      ) {
        cancel();
        return;
      }
    }
  };
  contents.on('did-start-navigation', navigating);
  contents.once('destroyed', cancel);
  contents.once('render-process-gone', cancel);
  parent.once('closed', cancel);
  let selected: string | undefined;
  try {
    if (!choices.length) return;
    const result = await dialog.showMessageBox(parent, {
      type: 'question',
      title: 'Use a passkey',
      message,
      buttons: ['Cancel', ...choices.map((choice) => choice.label)],
      cancelId: 0,
      defaultId: 0,
      noLink: true,
      signal: controller.signal,
    });
    if (!controller.signal.aborted && !frame.isDestroyed()) {
      selected = choices[result.response - 1]?.id;
      if (!selected) pickerCancelled.set(contents, Date.now());
    }
  } finally {
    contents.removeListener('did-start-navigation', navigating);
    contents.removeListener('destroyed', cancel);
    contents.removeListener('render-process-gone', cancel);
    parent.removeListener('closed', cancel);
    callback(selected);
  }
}

export function registerPasskeySession(target: Session) {
  if (registered.has(target)) return;
  registered.add(target);
  target.registerPreloadScript({
    type: 'frame',
    filePath: passkeyFeedbackPreload(),
    matches: ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*', 'chrome-extension://*/*'],
  });
  target.on('select-webauthn-account', (_event, details, callback) => {
    // The selection function always consumes the callback, including on errors.
    void selectPasskeyAccount(details, callback).catch(() => {});
  });
  target.on('select-webauthn-authenticator', (event, callback) => {
    void selectPasskeyAuthenticator(event, callback).catch(() => {});
  });
}

/** Register before creating views so every persistent login profile is covered. */
export async function registerPasskeys() {
  ipcMain.handle('passkey-failure', (event, report: unknown) =>
    showPasskeyFailure(event, report).catch(() => undefined),
  );
  ipcMain.on('passkey-release', (event, id: unknown) =>
    releasePasskeyFailure(event.sender, id),
  );
  registerPasskeySession(session.defaultSession);
  app.on('session-created', registerPasskeySession);
  const local = await configureLocalPasskeys();
  const system = configureBrowserPasskeys();
  platformAvailable = local || system;
  return platformAvailable;
}
