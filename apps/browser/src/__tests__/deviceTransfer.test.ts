/** @jest-environment node */
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  prepareTransfer,
  deliverFile,
  type TransferFile,
} from '../main/deviceTransfer';

const signal = new AbortController().signal;
const phone = {
  id: 'one',
  name: 'Fixture',
  serial: 'test-serial',
  platform: 'ios' as const,
};
let home: string;
const drive = () =>
  path.join(home, 'Library/Mobile Documents/com~apple~CloudDocs');
beforeEach(async () => {
  home = await fs.mkdtemp(path.join(os.tmpdir(), 'ku-transfer-'));
});
afterEach(async () => {
  await fs.rm(home, { recursive: true, force: true });
});

it('stages a private snapshot and reports the Mac copy, never iPhone delivery', async () => {
  await fs.mkdir(drive(), { recursive: true });
  const file = path.join(home, 'My report.pdf');
  await fs.writeFile(file, 'first');
  let temp!: string;
  const result = await prepareTransfer({ file }, signal, async (item) => {
    temp = item.file;
    await fs.writeFile(file, 'changed');
    return deliverFile(phone, item, signal, home);
  });
  expect(result.status).toBe('awaiting_sync');
  expect(result.name).toMatch(/^My report-[a-f0-9]{8}\.pdf$/);
  expect(
    await fs.readFile(
      path.join(drive(), 'Kudium Transfers', result.name),
      'utf8',
    ),
  ).toBe('first');
  await expect(fs.stat(temp)).rejects.toMatchObject({ code: 'ENOENT' });
});
it('does not invent iCloud storage or follow a redirected transfer folder', async () => {
  const send = (item: TransferFile) => deliverFile(phone, item, signal, home);
  await expect(prepareTransfer({ text: 'Hi' }, signal, send)).rejects.toThrow(
    'iCloud Drive',
  );
  await fs.mkdir(drive(), { recursive: true });
  await fs.symlink(home, path.join(drive(), 'Kudium Transfers'));
  await expect(prepareTransfer({ text: 'Hi' }, signal, send)).rejects.toThrow(
    'iCloud Drive',
  );
  expect(await fs.readdir(home)).toEqual(['Library']);
});
it('targets the selected Android serial and sends simulator media to Photos', async () => {
  const run = jest.fn().mockResolvedValue({});
  const file = path.join(home, 'Photo.jpg');
  await fs.writeFile(file, 'image');
  await prepareTransfer({ file }, signal, async (item) => {
    const android = { ...phone, platform: 'android' as const };
    expect(await deliverFile(android, item, signal, home, run)).toMatchObject({
      status: 'sent',
      destination: 'Downloads',
    });
    expect(run).toHaveBeenCalledWith(
      'adb',
      ['-s', phone.serial, 'push', item.file, '/sdcard/Download/' + item.name],
      expect.objectContaining({ signal }),
    );
    await deliverFile({ ...phone, kind: 'simulator' }, item, signal, home, run);
    expect(run).toHaveBeenCalledWith(
      '/usr/bin/xcrun',
      ['simctl', 'addmedia', phone.serial, item.file],
      expect.anything(),
    );
  });
});
it('rejects cancelled, unsupported and oversized sources before dispatch', async () => {
  const send = jest.fn();
  const file = path.join(home, 'large.mp4');
  await fs.writeFile(file, 'x');
  await fs.truncate(file, 64 * 1024 * 1024 + 1);
  await expect(prepareTransfer({ file }, signal, send)).rejects.toThrow(
    '64 MiB',
  );
  await expect(
    prepareTransfer({ file: 'code.sh' }, signal, send),
  ).rejects.toThrow();
  await expect(
    prepareTransfer({ text: 'note' }, AbortSignal.abort(), send),
  ).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});
