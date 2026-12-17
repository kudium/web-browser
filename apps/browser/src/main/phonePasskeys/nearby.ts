import { app } from 'electron';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { ADVERT_BYTES } from './protocol';
import { PhonePasskeyError } from './webauthn';

const NAME = 'assets/native/kudiumbrowser-passkey-nearby';

function helperPath() {
  if (process.platform !== 'darwin') return undefined;
  const candidates = [
    path.join(process.resourcesPath || '', NAME),
    path.join(app.getAppPath(), NAME),
  ];
  if (!app.isPackaged)
    candidates.push(path.resolve(app.getAppPath(), '../..', NAME));
  return candidates.find((candidate) => fs.existsSync(candidate));
}

let available: boolean | undefined;
/** Windows has its own phone flow. Linux has no Bluetooth helper yet. */
export function phonePasskeysAvailable() {
  available ??= !!helperPath();
  return available;
}

/**
 * Resolves with the first advertisement the caller recognizes. Bluetooth runs
 * only while this is pending, and stops with the request.
 */
export function findNearbyPhone<T>(
  match: (advert: Uint8Array) => T | undefined,
  signal: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const helper = helperPath();
    if (!helper) {
      reject(new PhonePasskeyError('bluetooth-unavailable'));
      return;
    }
    signal.throwIfAborted();
    const child = spawn(helper, [], { stdio: ['pipe', 'pipe', 'ignore'] });
    let settled = false;
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', cancel);
      child.kill();
      finish();
    };
    const fail = (
      reason: 'bluetooth-off' | 'bluetooth-denied' | 'bluetooth-unavailable',
    ) => settle(() => reject(new PhonePasskeyError(reason)));
    function cancel() {
      settle(() => reject(signal.reason));
    }
    signal.addEventListener('abort', cancel, { once: true });
    child.on('error', () => fail('bluetooth-unavailable'));
    child.on('exit', () => fail('bluetooth-unavailable'));
    child.stdin.on('error', () => {});
    let pending = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text: string) => {
      const lines = (pending + text).split('\n');
      pending = (lines.pop() || '').slice(-256);
      for (const line of lines) {
        if (settled) return;
        if (line === 'state off') fail('bluetooth-off');
        else if (line === 'state denied') fail('bluetooth-denied');
        else if (line === 'state unavailable') fail('bluetooth-unavailable');
        else if (line.startsWith('advert ')) {
          const advert = Buffer.from(line.slice(7), 'hex');
          const found =
            advert.length === ADVERT_BYTES ? match(advert) : undefined;
          if (found !== undefined) settle(() => resolve(found));
        }
      }
    });
  });
}
