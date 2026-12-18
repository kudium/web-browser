/** @jest-environment node */
import { EventEmitter } from 'events';
import type { Session, WebContents } from 'electron';
import {
  allowRejectedCertificate,
  allowWebsiteCertificateErrors,
  certificateErrorFor,
  untrustedCertificate,
} from '../main/websiteCertificates';

const page = (session: Session, url = 'https://expired.example/path') => {
  let destroyed = false;
  const contents = Object.assign(new EventEmitter(), {
    session,
    isDestroyed: () => destroyed,
    getURL: () => url,
    destroy: () => { destroyed = true; },
  });
  return contents;
};
const fail = (contents: EventEmitter, fingerprint = 'sha256/one', url = 'https://expired.example/path') => {
  const event = { preventDefault: jest.fn() };
  const callback = jest.fn();
  contents.emit('certificate-error', event, url, 'net::ERR_CERT_DATE_INVALID', { fingerprint }, callback, true);
  return { event, callback };
};

it('rejects an invalid certificate until the person chooses to visit, for that certificate only', async () => {
  const session = {} as Session;
  const contents = page(session);
  const changed = jest.fn();
  allowWebsiteCertificateErrors(contents as unknown as WebContents, changed);

  // First visit: Chromium rejects it and the warning page shows.
  let attempt = fail(contents);
  expect(attempt.event.preventDefault).not.toHaveBeenCalled();
  expect(certificateErrorFor(session, 'https://expired.example')).toBeUndefined();
  expect(untrustedCertificate(contents as unknown as WebContents)).toBe(false);

  // "Visit this website anyway" covers the certificate that was shown.
  expect(allowRejectedCertificate(session, 'https://expired.example/other')).toBe(true);
  attempt = fail(contents);
  expect(attempt.event.preventDefault).toHaveBeenCalled();
  expect(attempt.callback).not.toHaveBeenCalled();
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(attempt.callback).toHaveBeenCalledWith(true);
  expect(changed).toHaveBeenCalled();
  expect(certificateErrorFor(session, 'https://expired.example')).toBe('net::ERR_CERT_DATE_INVALID');
  expect(untrustedCertificate(contents as unknown as WebContents)).toBe(true);

  // A different certificate for the same site is rejected again.
  expect(fail(contents, 'sha256/two').event.preventDefault).not.toHaveBeenCalled();
  // Other sessions and origins are unaffected.
  expect(certificateErrorFor({} as Session, 'https://expired.example')).toBeUndefined();
  expect(allowRejectedCertificate(session, 'https://never-seen.example')).toBe(false);
});

it('never accepts an address the browser chose itself', () => {
  const session = {} as Session;
  const contents = page(session);
  allowWebsiteCertificateErrors(contents as unknown as WebContents, jest.fn(), () => true);
  fail(contents);
  expect(allowRejectedCertificate(session, 'https://expired.example')).toBe(false);
});

it('finishes the pending certificate callback without publishing a destroyed tab', async () => {
  const session = {} as Session;
  const contents = page(session, 'https://invalid.example');
  const changed = jest.fn();
  allowWebsiteCertificateErrors(contents as unknown as WebContents, changed);
  fail(contents, 'sha256/x', 'https://invalid.example');
  allowRejectedCertificate(session, 'https://invalid.example');
  const { callback } = fail(contents, 'sha256/x', 'https://invalid.example');
  contents.destroy();
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(callback).toHaveBeenCalledWith(false);
  expect(callback).toHaveBeenCalledTimes(1);
  expect(changed).not.toHaveBeenCalled();
});
