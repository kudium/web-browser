/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import { app, ipcMain } from 'electron';
import { registerDownloadLibrary } from '../main/downloads';

jest.mock('electron', () => ({
  app: {
    getPath: jest.fn(),
    getFileIcon: jest.fn(),
    on: jest.fn(),
    whenReady: jest.fn(async () => {}),
  },
  ipcMain: { handle: jest.fn() },
  BrowserWindow: { getAllWindows: () => [] },
  shell: {},
  session: { defaultSession: { on: jest.fn() } },
  screen: {},
}));
jest.mock('../main/preferences', () => ({ getBrowserPreferences: () => ({}) }));
jest.mock('../main/privateSessions', () => ({
  isPrivateSession: (s: { private?: boolean }) => !!s?.private,
}));

it('drags only intact completed files in the requesting session and rechecks after icon loading', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-download-drag-'));
  const file = path.join(root, 'report.txt');
  fs.writeFileSync(file, 'file');
  const race = path.join(root, 'race.txt');
  fs.writeFileSync(race, 'file');
  const symlink = path.join(root, 'link.txt');
  fs.symlinkSync(file, symlink);
  const entries = [
    ['file', file],
    ['race', race],
    ['symlink', symlink],
    ['active', file],
  ].map(([id, p]) => ({
    id,
    path: p,
    name: path.basename(p),
    mime: 'text/plain',
    startedAt: 1,
    receivedBytes: 4,
    totalBytes: 4,
    state: id === 'active' ? 'progressing' : 'completed',
    paused: false,
  }));
  fs.writeFileSync(
    path.join(root, 'download-history.json'),
    JSON.stringify(entries),
  );
  jest.mocked(app.getPath).mockReturnValue(root);
  const icon = {} as Electron.NativeImage;
  jest.mocked(app.getFileIcon).mockResolvedValue(icon);
  const sender = Object.assign(new EventEmitter(), {
    mainFrame: {},
    session: {},
    startDrag: jest.fn(),
    isDestroyed: () => false,
    getURL: () => 'file:///browser/index.html',
  });
  const event = { sender, senderFrame: sender.mainFrame };
  registerDownloadLibrary(
    () => {},
    (c) => c === (sender as unknown),
  );
  const handler = jest
    .mocked(ipcMain.handle)
    .mock.calls.find(([channel]) => channel === 'browser-downloads')![1];
  try {
    await handler(event as never, 'prepare-drag', 'file');
    await handler(event as never, 'drag', 'file');
    expect(sender.startDrag).toHaveBeenLastCalledWith({
      file: fs.realpathSync(file),
      icon,
    });
    sender.startDrag.mockClear();
    await expect(
      handler({ ...event, senderFrame: {} } as never, 'drag', 'file'),
    ).rejects.toThrow('Untrusted');
    await expect(
      handler(event as never, 'drag', '/etc/passwd'),
    ).rejects.toThrow('completed');
    await expect(handler(event as never, 'drag', 'active')).rejects.toThrow(
      'completed',
    );
    await expect(handler(event as never, 'drag', 'symlink')).rejects.toThrow(
      'replaced',
    );
    sender.session = { private: true } as never;
    await expect(handler(event as never, 'drag', 'file')).rejects.toThrow(
      'completed',
    );
    sender.session = {};
    jest.mocked(app.getFileIcon).mockImplementationOnce(async () => {
      fs.utimesSync(race, new Date(), new Date(Date.now() + 10000));
      return icon;
    });
    await expect(handler(event as never, 'drag', 'race')).rejects.toThrow(
      'changed',
    );
    expect(sender.startDrag).not.toHaveBeenCalled();
    jest.mocked(app.getFileIcon).mockImplementationOnce(async () => {
      sender.emit(
        'did-start-navigation',
        {},
        'https://example.test',
        false,
        true,
      );
      return icon;
    });
    await expect(handler(event as never, 'drag', 'file')).rejects.toThrow(
      'access changed',
    );
    expect(sender.listenerCount('did-start-navigation')).toBe(0);
    await handler(event as never, 'prepare-drag', 'file');
    fs.unlinkSync(file);
    fs.symlinkSync(race, file);
    await expect(handler(event as never, 'drag', 'file')).rejects.toThrow(
      'replaced',
    );
    expect(sender.startDrag).not.toHaveBeenCalled();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
