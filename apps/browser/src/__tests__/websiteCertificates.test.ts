/** @jest-environment node */
import { EventEmitter } from 'events';
import type { Session, WebContents } from 'electron';
import {
  allowWebsiteCertificateErrors,
  certificateErrorFor,
} from '../main/websiteCertificates';

it('loads invalid certificates and keeps warnings scoped to the session and origin', async () => {
  const session = {} as Session;
  const contents = Object.assign(new EventEmitter(), { session, isDestroyed: () => false });
  const changed = jest.fn();
  allowWebsiteCertificateErrors(contents as unknown as WebContents, changed);
  const event = { preventDefault: jest.fn() };
  const callback = jest.fn();
  contents.emit(
    'certificate-error',
    event,
    'https://expired.example/path',
    'net::ERR_CERT_DATE_INVALID',
    {},
    callback,
    true
  );
  expect(event.preventDefault).toHaveBeenCalled();
  expect(callback).not.toHaveBeenCalled();
  expect(changed).not.toHaveBeenCalled();
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(callback).toHaveBeenCalledWith(true);
  expect(changed).toHaveBeenCalled();
  expect(certificateErrorFor(session, 'https://expired.example')).toBe(
    'net::ERR_CERT_DATE_INVALID'
  );
  expect(certificateErrorFor(session, 'https://valid.example')).toBeUndefined();
  expect(
    certificateErrorFor({} as Session, 'https://expired.example')
  ).toBeUndefined();
});

it('finishes the pending certificate callback without publishing a destroyed tab', async () => {
  let destroyed = false;
  const contents = Object.assign(new EventEmitter(), { session: {} as Session, isDestroyed: () => destroyed });
  const changed = jest.fn();
  allowWebsiteCertificateErrors(contents as unknown as WebContents, changed);
  const callback = jest.fn();
  contents.emit('certificate-error', { preventDefault: jest.fn() }, 'https://invalid.example', 'net::ERR_CERT_AUTHORITY_INVALID', {}, callback);
  destroyed = true;
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(callback).toHaveBeenCalledWith(false);
  expect(callback).toHaveBeenCalledTimes(1);
  expect(changed).not.toHaveBeenCalled();
});
