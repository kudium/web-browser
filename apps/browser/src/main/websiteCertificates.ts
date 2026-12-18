import type { Session, WebContents } from 'electron';

// Chromium reuses certificate exceptions across tabs in the same session.
const errors = new WeakMap<Session, Map<string, string>>();
/** Exceptions the person chose for this run: origin → certificate fingerprint. */
const exceptions = new WeakMap<Session, Map<string, string>>();
/** The last rejected main-frame certificate per origin, offered on the warning page. */
const rejected = new WeakMap<Session, Map<string, string>>();

const sessionMap = (store: WeakMap<Session, Map<string, string>>, session: Session) => {
  let map = store.get(session);
  if (!map) {
    map = new Map();
    store.set(session, map);
  }
  return map;
};

export function certificateErrorFor(session: Session, origin: string) {
  return errors.get(session)?.get(origin);
}

/** True when the page is shown despite an invalid certificate; saved data and permissions stay off. */
export function untrustedCertificate(contents: WebContents) {
  try {
    const { origin, protocol } = new URL(contents.getURL());
    return protocol === 'https:' && !!certificateErrorFor(contents.session, origin);
  } catch {
    return false;
  }
}

/**
 * The person chose to visit this origin anyway. The exception covers only the
 * certificate they saw, lasts until the browser quits and never applies to
 * addresses the browser chose itself.
 */
export function allowRejectedCertificate(session: Session, url: string) {
  let origin: string;
  try {
    origin = new URL(url).origin;
  } catch {
    return false;
  }
  const fingerprint = rejected.get(session)?.get(origin);
  if (!fingerprint) return false;
  sessionMap(exceptions, session).set(origin, fingerprint);
  return true;
}

/** Website contents only; app UI and update requests keep Chromium's own checks. */
export function allowWebsiteCertificateErrors(
  contents: WebContents,
  changed: () => void,
  /** An address the browser chose, not the user, must prove its identity. */
  requireValid: (url: string) => boolean = () => false
) {
  contents.on(
    'certificate-error',
    (event, url, error, certificate, callback, isMainFrame) => {
      let origin: string;
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:') return;
        origin = parsed.origin;
      } catch {
        return;
      }
      // Without preventDefault, Chromium rejects the certificate and the
      // page fails with a certificate error, shown as a warning page.
      if (requireValid(url)) return;
      const fingerprint = certificate?.fingerprint || '';
      const allowed = !!fingerprint && exceptions.get(contents.session)?.get(origin) === fingerprint;
      if (!allowed) {
        if (isMainFrame !== false && fingerprint) sessionMap(rejected, contents.session).set(origin, fingerprint);
        return;
      }
      sessionMap(errors, contents.session).set(origin, error);
      event.preventDefault();
      // Electron emits this event on WebContents and then app using the same
      // native request. Completing it synchronously can free request_url before
      // the app event converts it to V8 (Electron 45, native use-after-free).
      // Finish only once native event dispatch has unwound, including when
      // this tab closes.
      setImmediate(() => {
        callback(!contents.isDestroyed());
        if (!contents.isDestroyed()) changed();
      });
    }
  );
}
