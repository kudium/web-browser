import { app, BrowserWindow, dialog, session, webContents } from 'electron';
import type { Session, SelectWebauthnAccountDetails } from 'electron';
import { execFile } from 'child_process';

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
  const parent =
    contents &&
    (BrowserWindow.fromWebContents(contents) ||
      BrowserWindow.getAllWindows().find((window) =>
        window.contentView.children.some(
          (view) => 'webContents' in view && view.webContents === contents,
        ),
      ));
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
  registerPasskeySession(session.defaultSession);
  app.on('session-created', registerPasskeySession);
  const local = await configureLocalPasskeys();
  const system = configureBrowserPasskeys();
  return local || system;
}
