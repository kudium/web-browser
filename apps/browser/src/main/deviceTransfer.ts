import { constants, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Phone } from '../browser/devices';
import { toolsPath } from './deviceSetup';

const execute = promisify(execFile);
const limit = 64 * 1024 * 1024;
const media = /\.(jpe?g|png|gif|webp|heic|heif|mov|mp4|m4v)$/i;
const documents =
  /\.(txt|md|csv|json|pdf|rtf|docx?|xlsx?|pptx?|wav|mp3|m4a|aac|ogg|webm|zip)$/i;
export type TransferFile = { file: string; name: string; size: number };
export type TransferReceipt = {
  name: string;
  destination: string;
  status: 'sent' | 'awaiting_sync';
};

export function transferDestination(phone: Phone, name: string) {
  if (phone.platform === 'android') return 'Downloads';
  if (phone.kind === 'simulator' && media.test(name)) return 'Simulator Photos';
  return 'Files → iCloud Drive → Kudium Transfers';
}

// Freeze a bounded, private copy before asking for permission. No renderer or
// model can supply a Mac path. Never return the temporary path in a receipt.
export async function prepareTransfer<T>(
  source: { file: string } | { text: string },
  signal: AbortSignal,
  send: (file: TransferFile) => Promise<T>,
) {
  signal.throwIfAborted();
  const original = 'file' in source ? path.basename(source.file) : 'Note.txt';
  if (!media.test(original) && !documents.test(original))
    throw Error('Choose an image, video, audio file, document or ZIP archive.');
  const ext = path.extname(original);
  const stem =
    path
      .basename(original, ext)
      .replace(/[^\p{L}\p{N} _-]/gu, '_')
      .slice(0, 44)
      .trim() || 'File';
  const name = stem + '-' + randomUUID().slice(0, 8) + ext;
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'kudium-send-'));
  const file = path.join(folder, name);
  try {
    if ('text' in source) {
      if (
        typeof source.text !== 'string' ||
        !source.text.trim() ||
        source.text.length > 16000
      )
        throw Error('Send between 1 and 16,000 characters as a text file.');
      await fs.writeFile(file, source.text, { signal, mode: 0o600 });
    } else {
      const input = await fs.open(
        source.file,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      try {
        const stat = await input.stat();
        if (!stat.isFile() || !stat.size || stat.size > limit)
          throw Error('Choose a nonempty file up to 64 MiB.');
        await fs.writeFile(
          file,
          input.createReadStream({ end: stat.size - 1, autoClose: false }),
          { signal, mode: 0o600 },
        );
        if ((await fs.stat(file)).size !== stat.size)
          throw Error('File changed.');
      } finally {
        await input.close();
      }
    }
    signal.throwIfAborted();
    return await send({ file, name, size: (await fs.stat(file)).size });
  } catch (error) {
    signal.throwIfAborted();
    // An OS error may include the user's absolute path.
    if (error instanceof Error && 'code' in error)
      throw Error(
        'Could not read the selected file. Check that it is available on this Mac.',
      );
    throw error;
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
}

export async function deliverFile(
  phone: Phone & { serial: string },
  item: TransferFile,
  signal: AbortSignal,
  home = os.homedir(),
  run = execute,
): Promise<TransferReceipt> {
  const { name, file } = item;
  const destination = transferDestination(phone, name);
  const options = {
    signal,
    timeout: 90000,
    env: { HOME: os.homedir(), PATH: toolsPath },
  };
  signal.throwIfAborted();
  try {
    if (phone.platform === 'android')
      await run(
        'adb',
        ['-s', phone.serial, 'push', file, '/sdcard/Download/' + name],
        options,
      );
    else if (phone.kind === 'simulator' && media.test(name))
      await run(
        '/usr/bin/xcrun',
        ['simctl', 'addmedia', phone.serial, file],
        options,
      );
    else {
      const root = path.join(
        home,
        'Library/Mobile Documents/com~apple~CloudDocs',
      );
      const folder = path.join(root, 'Kudium Transfers');
      // Never create a fake iCloud root on a Mac without Drive.
      if (!(await fs.lstat(root)).isDirectory()) throw Error();
      await fs.mkdir(folder, { mode: 0o700 }).catch((error) => {
        if (error.code !== 'EEXIST') throw error;
      });
      if (!(await fs.lstat(folder)).isDirectory()) throw Error();
      signal.throwIfAborted();
      await fs.copyFile(file, path.join(folder, name), constants.COPYFILE_EXCL);
      return { name, destination, status: 'awaiting_sync' };
    }
    return { name, destination, status: 'sent' };
  } catch {
    signal.throwIfAborted();
    throw Error(
      destination.includes('iCloud')
        ? 'Cannot copy to iCloud Drive. Check iCloud Drive on this Mac and the device, then check Files before retrying.'
        : 'Transfer could not be confirmed. Check ' +
            destination +
            ' before retrying.',
    );
  }
}
