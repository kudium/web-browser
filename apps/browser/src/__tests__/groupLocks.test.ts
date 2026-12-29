/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { app, BrowserWindow, ipcMain, powerMonitor } from 'electron';
import {
  GroupLockService,
  getGroupLocks,
  refreshGroupLockSupport,
  registerGroupLocks,
} from '../main/groupLocks';

jest.mock('../main/localStorage', () => ({
  safeStorage: jest.requireMock('electron').safeStorage,
}));

jest.mock('electron', () => {
  const { EventEmitter } = jest.requireActual('events');
  return {
    app: Object.assign(new EventEmitter(), {
      getPath: jest.fn(),
      whenReady: () => Promise.resolve(),
    }),
    ipcMain: { handle: jest.fn() },
    powerMonitor: new EventEmitter(),
    BrowserWindow: { getAllWindows: jest.fn(() => []) },
  };
});
let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudiumbrowser-group-lock-test-')
  );
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
const create = (authenticate = jest.fn().mockResolvedValue(undefined)) =>
  new GroupLockService(path.join(root, 'locks.json'), authenticate);
it('persists protection but only grants per-group access in memory for the browser session', async () => {
  const auth = jest.fn().mockResolvedValue(undefined);
  const locks = create(auth);
  await locks.change('protect', 'work');
  await locks.change('protect', 'personal');
  expect(locks.locked('work')).toBe(true);
  await locks.change('unlock', 'work');
  await locks.change('unlock', 'work');
  expect(auth).toHaveBeenCalledTimes(1);
  expect(locks.locked('personal')).toBe(true);
  expect(create().locked('work')).toBe(true);
  expect(
    JSON.parse(fs.readFileSync(path.join(root, 'locks.json'), 'utf8'))
  ).toEqual({ version: 1, groups: ['work', 'personal'] });
  locks.revoke();
  expect(locks.locked('work')).toBe(true);
});
it('rejects cancellation and cannot remove protection without authentication', async () => {
  const locks = create(jest.fn().mockRejectedValue(new Error('Cancelled')));
  await locks.change('protect', 'work');
  await expect(locks.change('unlock', 'work')).rejects.toThrow('Cancelled');
  await expect(locks.change('unprotect', 'work')).rejects.toThrow('Cancelled');
  expect(locks.locked('work')).toBe(true);
});
it('revokes in-flight authentication when the OS locks or the requesting window closes', async () => {
  let finish: () => void = () => {};
  const locks = create(
    jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    )
  );
  await locks.change('protect', 'work');
  const pending = locks.change('unlock', 'work');
  locks.revoke();
  finish();
  await expect(pending).rejects.toThrow('locked during authentication');
  const closed = locks.change('unlock', 'work', () => false);
  finish();
  await expect(closed).rejects.toThrow();
  expect(locks.locked('work')).toBe(true);
});
it('deduplicates concurrent prompts and supports explicit relocking and removing protection', async () => {
  let finish: () => void = () => {};
  const auth = jest.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      })
  );
  const locks = create(auth);
  await locks.change('protect', 'work');
  const first = locks.change('unlock', 'work');
  const second = locks.change('unlock', 'work');
  finish();
  await Promise.all([first, second]);
  expect(auth).toHaveBeenCalledTimes(1);
  await locks.change('unprotect', 'work');
  expect(locks.snapshot().protected).toEqual([]);
  await locks.change('protect', 'work');
  expect(locks.locked('work')).toBe(true);
});
it('recovers a conservative lock set without dropping the latest protected group, and fails closed without a valid backup', async () => {
  const locks = create();
  await locks.change('protect', 'work');
  await locks.change('protect', 'personal');
  const file = path.join(root, 'locks.json');
  fs.writeFileSync(file, 'broken');
  const recovered = create();
  expect(recovered.locked('work')).toBe(true);
  expect(recovered.locked('personal')).toBe(true);
  fs.writeFileSync(`${file}.backup`, 'broken');
  const unavailable = create();
  expect(unavailable.locked('any-group')).toBe(true);
  await expect(unavailable.change('unlock', 'work')).rejects.toThrow(
    'could not be recovered'
  );
});

it('a revoked caller cannot protect or relock a group', async () => {
  const locks = create();
  await expect(
    locks.change('protect', 'new-group', () => false)
  ).rejects.toThrow('revoked');
  expect(locks.snapshot().protected).toEqual([]);
  await locks.change('protect', 'work');
  await locks.change('unlock', 'work');
  await expect(locks.change('lock', 'work', () => false)).rejects.toThrow(
    'revoked'
  );
  expect(locks.locked('work')).toBe(false);
});

it('relocks protected groups on system lock and sleep, broadcasts state, and requires fresh authentication', async () => {
  (app.getPath as jest.Mock).mockReturnValue(root);
  const send = jest.fn();
  (BrowserWindow.getAllWindows as jest.Mock).mockReturnValue([
    { isDestroyed: () => false, webContents: { send } },
  ]);
  const authenticate = jest.fn().mockResolvedValue(undefined);
  registerGroupLocks(() => true, {
    authenticate,
    available: async () => true,
  });
  await app.whenReady();
  const locks = getGroupLocks();
  await locks.change('protect', 'work');
  await locks.change('unlock', 'work');
  await locks.change('unlock', 'work');
  expect(authenticate).toHaveBeenCalledTimes(1);

  for (const event of ['lock-screen', 'suspend']) {
    powerMonitor.emit(event);
    expect(locks.locked('work')).toBe(true);
    expect(send).toHaveBeenLastCalledWith(
      'group-lock-state',
      expect.objectContaining({ protected: ['work'], unlocked: [] })
    );
    await locks.change('unlock', 'work');
    expect(locks.locked('work')).toBe(false);
  }
  expect(authenticate).toHaveBeenCalledTimes(3);
  app.emit('before-quit');
  expect(locks.locked('work')).toBe(true);
});

it('enables locks once secure storage finishes starting, without a restart', async () => {
  (app.getPath as jest.Mock).mockReturnValue(root);
  const contents: any = Object.assign(new (jest.requireActual('events').EventEmitter)(), { send: jest.fn(), mainFrame: {}, isDestroyed: () => false, getURL: () => 'app://kudium' });
  (BrowserWindow.getAllWindows as jest.Mock).mockReturnValue([{ isDestroyed: () => false, webContents: contents }]);
  let ready = false;
  const available = jest.fn(async () => ready);
  (ipcMain.handle as jest.Mock).mockClear();
  registerGroupLocks((candidate) => candidate === contents, { authenticate: jest.fn(), available });
  const request = (ipcMain.handle as jest.Mock).mock.calls[0][1];
  const event = { sender: contents, senderFrame: contents.mainFrame };
  await expect(request(event, { action: 'status' })).resolves.toMatchObject({ available: false });
  ready = true;
  await refreshGroupLockSupport();
  expect(contents.send).toHaveBeenLastCalledWith('group-lock-state', expect.objectContaining({ available: true }));
  await expect(request(event, { action: 'status' })).resolves.toMatchObject({ available: true });
  const checks = available.mock.calls.length;
  await refreshGroupLockSupport();
  expect(available).toHaveBeenCalledTimes(checks);
});
