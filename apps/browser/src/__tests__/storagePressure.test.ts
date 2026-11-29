/** @jest-environment node */
jest.mock('electron', () => ({ app: {}, BrowserWindow: {}, shell: {} }));
jest.mock('../main/appToast', () => ({
  showAppToast: jest.fn(async () => {}),
}));
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  createStoragePressureCheck,
  isSiteQuotaError,
  storageThreshold,
} from '../main/storagePressure';
import {
  onStoragePressure,
  reportStorageFailure,
} from '../main/storagePressureEvents';
import { atomicStorageWrite } from '../main/storageFiles';

const GiB = 1024 ** 3;
it('warns once per low-disk episode and rearms only after meaningful recovery', async () => {
  let available = GiB / 2;
  const notify = jest.fn(),
    monitor = createStoragePressureCheck(
      async () => ({ available, total: 100 * GiB }),
      notify,
    );
  await monitor.check(true);
  await monitor.check(true);
  monitor.full();
  expect(notify).toHaveBeenCalledTimes(1);
  available = 1.5 * GiB;
  await monitor.check(true);
  available = GiB / 2;
  await monitor.check(true);
  expect(notify).toHaveBeenCalledTimes(1);
  available = 3 * GiB;
  await monitor.check(true);
  available = GiB / 2;
  await monitor.check(true);
  expect(notify).toHaveBeenCalledTimes(2);
  expect(storageThreshold({ available: 1, total: 10 * GiB })).toBe(0.1 * GiB);
});
it('coalesces and throttles focus checks and ignores late results after disposal', async () => {
  let resolve!: (value: { available: number; total: number }) => void;
  let now = 0;
  const notify = jest.fn(),
    read = jest.fn(
      () =>
        new Promise<{ available: number; total: number }>((done) => {
          resolve = done;
        }),
    );
  const monitor = createStoragePressureCheck(read, notify, () => now);
  const first = monitor.check();
  await monitor.check(true);
  expect(read).toHaveBeenCalledTimes(1);
  resolve({ available: 3 * GiB, total: 100 * GiB });
  await first;
  now = 100;
  await monitor.check();
  expect(read).toHaveBeenCalledTimes(1);
  now = 300001;
  const pending = monitor.check();
  monitor.dispose();
  resolve({ available: 0, total: 100 * GiB });
  await pending;
  monitor.full();
  expect(notify).not.toHaveBeenCalled();
});
it('does not mistake an unavailable or invalid volume for storage exhaustion', async () => {
  const notify = jest.fn();
  for (const value of [
    undefined,
    { available: NaN, total: GiB },
    { available: 0, total: 0 },
  ]) {
    await createStoragePressureCheck(async () => value, notify).check();
  }
  await createStoragePressureCheck(async () => {
    throw new Error('Unavailable');
  }, notify).check();
  expect(notify).not.toHaveBeenCalled();
  expect(
    isSiteQuotaError(
      'Uncaught (in promise) QuotaExceededError: quota exceeded',
    ),
  ).toBe(true);
  expect(isSiteQuotaError('NetworkError: failed to fetch')).toBe(false);
});
it('reports only native space errors and preserves the original write failure and saved data', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-space-test-')),
    file = path.join(root, 'saved.bin');
  fs.writeFileSync(file, 'Original data');
  const listener = jest.fn(),
    stop = onStoragePressure(listener);
  reportStorageFailure(new Error('ENOSPC text from a site'));
  reportStorageFailure({ code: 'EACCES' });
  expect(listener).not.toHaveBeenCalled();
  const failure = Object.assign(new Error('no space'), { code: 'ENOSPC' });
  const write = jest.spyOn(fs, 'writeFileSync').mockImplementation(() => {
    throw failure;
  });
  try {
    expect(() => atomicStorageWrite(file, 'new data')).toThrow(failure);
    expect(listener).toHaveBeenCalledWith({ kind: 'full' });
    expect(fs.readFileSync(file, 'utf8')).toBe('Original data');
    expect(fs.readdirSync(root)).toEqual(['saved.bin']);
  } finally {
    write.mockRestore();
    stop();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
