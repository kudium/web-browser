import type { Session, WebContents } from 'electron';

// Chromium reuses certificate exceptions across tabs in the same session.
const errors = new WeakMap<Session, Map<string, string>>();

export function certificateErrorFor(session: Session, origin: string) {
  return errors.get(session)?.get(origin);
}

/** Only website contents opt in; app UI and update requests keep TLS checks. */
export function allowWebsiteCertificateErrors(
  contents: WebContents,
  changed: () => void,
  /** An address the browser chose, not the user, must prove its identity. */
  requireValid: (url: string) => boolean = () => false
) {
  contents.on(
    'certificate-error',
    (event, url, error, _certificate, callback) => {
      let origin: string;
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:') return;
        origin = parsed.origin;
      } catch {
        return;
      }
      // Without preventDefault, Chromium rejects the certificate.
      if (requireValid(url)) return;
      let sessionErrors = errors.get(contents.session);
      if (!sessionErrors) {
        sessionErrors = new Map();
        errors.set(contents.session, sessionErrors);
      }
      sessionErrors.set(origin, error);
      event.preventDefault();
      // Electron emits this event on WebContents and then app using the same
      // native request. Completing it synchronously can free request_url before
      // the app event converts it to V8 (Electron 45, native use-after-free).
      // Preserve the existing website certificate policy, but finish only once
      // native event dispatch has unwound, including when this tab closes.
      setImmediate(() => {
        callback(!contents.isDestroyed());
        if (!contents.isDestroyed()) changed();
      });
    }
  );
}
