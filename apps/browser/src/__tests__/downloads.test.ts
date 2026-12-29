import fs from 'fs';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import { app, shell, ipcMain, session as electronSession } from 'electron';
import {
  getDownloadHistory,
  pruneDownloadHistory,
  performDownloadAction,
  registerDownloadLibrary,
  trackDownloads,
} from '../main/downloads';
import { getBrowserPreferences } from '../main/preferences';
import { downloadKind, downloadDateGroup } from '../browser/downloads';

jest.mock('electron', () => ({
  app: {
    getPath: jest.fn(),
    on: jest.fn(),
    whenReady: jest.fn(async () => {}),
  },
  session: { defaultSession: { on: jest.fn() }, fromPartition: jest.fn() },
  BrowserWindow: { getAllWindows: () => [] },
  shell: { openPath: jest.fn(async () => ''), showItemInFolder: jest.fn() },
  ipcMain: { handle: jest.fn() },
  nativeImage: {},
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
}));
jest.mock('../main/preferences', () => ({
  getBrowserPreferences: jest.fn(() => ({ askDownloadLocation: false })),
}));

it('persists completed history and clears records without deleting files or active downloads', async () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudiumbrowser-downloads-'),
  );
  (app.getPath as jest.Mock).mockReturnValue(directory);
  const session = new EventEmitter();
  const create = (name: string) => {
    const item = Object.assign(new EventEmitter(), {
      getFilename: () => name,
      getSavePath: () => path.join(directory, name),
      setSavePath: jest.fn(),
      getMimeType: () => 'text/plain',
      getTotalBytes: () => 10,
      getReceivedBytes: () => 10,
      getState: () => 'progressing',
      isPaused: () => false,
      canResume: () => false,
    });
    session.emit('will-download', {}, item);
    return item;
  };
  try {
    trackDownloads(session as never);
    const completed = create('finished.txt');
    fs.writeFileSync(path.join(directory, 'finished.txt'), 'download');
    completed.emit('done', {}, 'completed');
    create('active.txt');
    const history = getDownloadHistory();
    expect(history).toHaveLength(2);
    const record = history.find((entry) => entry.state === 'completed')!;
    expect(
      JSON.parse(
        fs.readFileSync(path.join(directory, 'download-history.json'), 'utf8'),
      ),
    ).toHaveLength(2);
    const openDocument = jest.fn();
    const trusted = jest.fn(() => true);
    registerDownloadLibrary(jest.fn(), trusted, openDocument);
    const handler = (ipcMain.handle as jest.Mock).mock.calls.find(
      ([channel]) => channel === 'browser-downloads',
    )[1];
    const frame = {};
    const event = { sender: { mainFrame: frame, session }, senderFrame: frame };
    await expect(handler(event, 'open-browser', record.id)).resolves.toEqual(history);
    expect(openDocument).toHaveBeenCalledWith(new URL('file://' + record.path).href);
    await performDownloadAction('open-file', record.id);
    expect(shell.openPath).toHaveBeenCalledWith(record.path);
    expect(await performDownloadAction('open-browser', record.id)).toEqual({url: new URL('file://' + record.path).href});
    await expect(
      performDownloadAction('open-file', '/etc/passwd'),
    ).rejects.toThrow();
    await expect(
      performDownloadAction(
        'remove',
        history.find((entry) => entry.state === 'progressing')!.id,
      ),
    ).rejects.toThrow();
    const disk = fs.readFileSync(
      path.join(directory, 'download-history.json'),
      'utf8',
    );
    const rename = jest.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('Disk unavailable');
    });
    try {
      await expect(performDownloadAction('clear')).rejects.toThrow(
        'Disk unavailable',
      );
      await expect(performDownloadAction('remove', record.id)).rejects.toThrow(
        'Disk unavailable',
      );
      expect(() =>
        pruneDownloadHistory(7, record.endedAt! + 8 * 86400000),
      ).toThrow('Disk unavailable');
      expect(getDownloadHistory()).toEqual(history);
      expect(
        fs.readFileSync(path.join(directory, 'download-history.json'), 'utf8'),
      ).toBe(disk);
    } finally {
      rename.mockRestore();
    }
    expect(pruneDownloadHistory(0, record.endedAt! + 8 * 86400000)).toBe(0);
    expect(pruneDownloadHistory(7, record.endedAt! + 7 * 86400000)).toBe(0);
    expect(pruneDownloadHistory(7, record.endedAt! + 8 * 86400000)).toBe(1);
    expect(
      JSON.parse(
        fs.readFileSync(path.join(directory, 'download-history.json'), 'utf8'),
      ).map((entry: { id: string }) => entry.id),
    ).toEqual(getDownloadHistory().map((entry) => entry.id));
    await performDownloadAction('clear');
    expect(getDownloadHistory()).toHaveLength(1);
    expect(fs.readFileSync(record.path, 'utf8')).toBe('download');
    trusted.mockReturnValue(false);
    await expect(handler(event, 'clear')).rejects.toThrow('Untrusted');
    await expect(
      handler({ sender: { mainFrame: {} }, senderFrame: {} }, 'clear'),
    ).rejects.toThrow('Untrusted');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

it('groups downloads by date and identifies common file types', () => {
  const record = { name: 'photo.png', mime: '' } as never;
  expect(downloadKind(record)).toBe('Images');
  expect(downloadKind({ name: 'report.pdf', mime: '' } as never)).toBe(
    'Documents',
  );
  const now = new Date(2026, 10, 4, 12);
  expect(downloadDateGroup(new Date(2026, 10, 4).getTime(), now)).toBe('Today');
  expect(downloadDateGroup(new Date(2026, 10, 3).getTime(), now)).toBe(
    'Yesterday',
  );
});

it('preserves damaged native history before sanitizing and refuses replaced file targets', async () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudiumbrowser-download-recovery-'),
  );
  (app.getPath as jest.Mock).mockReturnValue(directory);
  const file = path.join(directory, 'file.txt');
  const target = path.join(directory, 'replacement.txt');
  fs.writeFileSync(file, 'download');
  fs.writeFileSync(target, 'replacement');
  const good = {
    id: 'kept',
    name: 'file.txt',
    path: file,
    mime: 'text/plain',
    startedAt: 1,
    receivedBytes: 8,
    totalBytes: 8,
    state: 'completed',
  };
  const raw = JSON.stringify([
    good,
    { ...good, path: target },
    null,
    { ...good, id: 'relative', path: '../outside' },
  ]);
  const historyFile = path.join(directory, 'download-history.json');
  fs.writeFileSync(historyFile, raw);
  let isolated!: typeof import('../main/downloads');
  jest.isolateModules(() => {
    // Reload native storage state to exercise startup from this fixture.
    // eslint-disable-next-line global-require
    isolated = require('../main/downloads');
  });
  try {
    expect(isolated.getDownloadHistory()).toHaveLength(1);
    expect(isolated.getDownloadHistory()[0]).toMatchObject(good);
    const backup = fs
      .readdirSync(directory)
      .find((name) => name.includes('.recovery-'))!;
    expect(fs.readFileSync(path.join(directory, backup), 'utf8')).toBe(raw);
    expect(fs.readFileSync(historyFile, 'utf8')).toBe(raw);
    expect(isolated.getDownloadRecovery()).toEqual({
      status: 'recovered',
      canReveal: true,
    });
    await isolated.performDownloadAction('reveal-recovery');
    expect(shell.showItemInFolder).toHaveBeenLastCalledWith(
      path.join(directory, backup),
    );
    (shell.showItemInFolder as jest.Mock).mockClear();
    let reopened!: typeof import('../main/downloads');
    jest.isolateModules(() => {
      // eslint-disable-next-line global-require
      reopened = require('../main/downloads');
    });
    expect(reopened.getDownloadHistory()).toHaveLength(1);
    expect(
      fs.readdirSync(directory).filter((name) => name.includes('.recovery-')),
    ).toHaveLength(1);
    await isolated.performDownloadAction('open-file', good.id);
    expect(shell.openPath).toHaveBeenLastCalledWith(file);
    (shell.openPath as jest.Mock).mockClear();
    fs.unlinkSync(file);
    fs.symlinkSync(target, file);
    await expect(
      isolated.performDownloadAction('open-file', good.id),
    ).rejects.toThrow('replaced');
    await expect(
      isolated.performDownloadAction('reveal', good.id),
    ).rejects.toThrow('replaced');
    expect(shell.openPath).not.toHaveBeenCalled();
    expect(shell.showItemInFolder).not.toHaveBeenCalled();
    fs.unlinkSync(file);
    fs.mkdirSync(file);
    await expect(
      isolated.performDownloadAction('open-file', good.id),
    ).rejects.toThrow('replaced');
    await expect(
      isolated.performDownloadAction('open-file', {} as any),
    ).rejects.toThrow('Invalid download');
    await isolated.performDownloadAction('clear');
    expect(JSON.parse(fs.readFileSync(historyFile, 'utf8'))).toEqual([]);
    expect(isolated.getDownloadRecovery()).toEqual({
      status: 'none',
      canReveal: false,
    });
    expect(fs.readFileSync(target, 'utf8')).toBe('replacement');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

it('refuses to overwrite corrupt history if its recovery copy cannot be written', async () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudiumbrowser-download-recovery-failure-'),
  );
  (app.getPath as jest.Mock).mockReturnValue(directory);
  const historyFile = path.join(directory, 'download-history.json');
  const raw = '{broken';
  fs.writeFileSync(historyFile, raw);
  let isolated!: typeof import('../main/downloads');
  jest.isolateModules(() => {
    // Reload native storage state to exercise startup from this fixture.
    // eslint-disable-next-line global-require
    isolated = require('../main/downloads');
  });
  const write = jest.spyOn(fs, 'writeFileSync').mockImplementation(() => {
    throw new Error('Disk unavailable');
  });
  try {
    expect(isolated.getDownloadHistory()).toEqual([]);
    expect(isolated.getDownloadRecovery()).toEqual({
      status: 'blocked',
      canReveal: true,
    });
    await isolated.performDownloadAction('reveal-recovery');
    expect(shell.showItemInFolder).toHaveBeenLastCalledWith(historyFile);
    await expect(isolated.performDownloadAction('clear')).rejects.toThrow(
      'Existing history was not changed',
    );
    expect(fs.readFileSync(historyFile, 'utf8')).toBe(raw);
  } finally {
    write.mockRestore();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

it('uses safe fallback names, avoids dangling-link collisions and follows save-path renames', () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudiumbrowser-download-name-'),
  );
  (app.getPath as jest.Mock).mockReturnValue(directory);
  const link = path.join(directory, 'download');
  fs.symlinkSync(path.join(directory, 'absent-target'), link);
  let isolated!: typeof import('../main/downloads');
  jest.isolateModules(() => {
    // eslint-disable-next-line global-require
    isolated = require('../main/downloads');
  });
  const session = new EventEmitter();
  let chosen = '';
  const item = Object.assign(new EventEmitter(), {
    getFilename: () => '..',
    getSavePath: () => chosen,
    setSavePath: jest.fn((filename: string) => {
      chosen = filename;
    }),
    getMimeType: () => 'text/plain',
    getTotalBytes: () => 0,
    getReceivedBytes: () => 0,
    getState: () => 'progressing',
    isPaused: () => false,
    canResume: () => false,
  });
  try {
    isolated.trackDownloads(session as never);
    session.emit('will-download', {}, item);
    expect(chosen).toBe(path.join(directory, 'download (1)'));
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(isolated.getDownloadHistory()[0]).toMatchObject({
      name: 'download (1)',
      path: chosen,
    });
    chosen = path.join(directory, 'renamed.txt');
    item.emit('done', {}, 'cancelled');
    expect(isolated.getDownloadHistory()[0]).toMatchObject({
      name: 'renamed.txt',
      path: chosen,
    });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

it('attributes live downloads to the originating WebContents and omits unowned history', () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudiumbrowser-download-owner-'),
  );
  (app.getPath as jest.Mock).mockReturnValue(directory);
  let isolated: typeof import('../main/downloads');
  jest.isolateModules(() => {
    // eslint-disable-next-line global-require
    isolated = require('../main/downloads');
  });
  const session = new EventEmitter();
  const create = (name: string, owner?: { id: number }) => {
    const item = Object.assign(new EventEmitter(), {
      getFilename: () => name,
      getSavePath: () => path.join(directory, name),
      setSavePath: jest.fn(),
      getMimeType: () => 'text/plain',
      getTotalBytes: () => 10,
      getReceivedBytes: () => 10,
      getState: () => 'progressing',
      isPaused: () => false,
      canResume: () => false,
    });
    session.emit('will-download', {}, item, owner);
    return item;
  };
  try {
    isolated!.trackDownloads(session as never);
    create('first.txt', { id: 11 });
    create('second.txt', { id: 12 });
    create('unowned.txt');
    expect(
      isolated!
        .getDownloadsForContents({ id: 11 } as never)
        .map((record) => record.name),
    ).toEqual(['first.txt']);
    expect(
      isolated!
        .getDownloadsForContents({ id: 12 } as never)
        .map((record) => record.name),
    ).toEqual(['second.txt']);
    expect(isolated!.getDownloadsForContents({ id: 13 } as never)).toEqual([]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

it('preserves scoped ownership across replacement WebContents and history reload', () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudiumbrowser-download-stable-owner-'),
  );
  (app.getPath as jest.Mock).mockReturnValue(directory);
  let manager: typeof import('../main/downloads');
  jest.isolateModules(() => {
    // eslint-disable-next-line global-require
    manager = require('../main/downloads');
  });
  const source = { id: 101 };
  const replacement = { id: 102 };
  const otherProfile = { id: 103 };
  const session = new EventEmitter();
  const item = Object.assign(new EventEmitter(), {
    getFilename: () => 'owned.txt',
    getSavePath: () => path.join(directory, 'owned.txt'),
    setSavePath: jest.fn(),
    getMimeType: () => 'text/plain',
    getTotalBytes: () => 4,
    getReceivedBytes: () => 4,
    getState: () => 'completed',
    isPaused: () => false,
    canResume: () => false,
  });
  try {
    manager!.bindDownloadSource(source as never, '["profile-a","tab-a"]');
    manager!.bindDownloadSource(replacement as never, '["profile-a","tab-a"]');
    manager!.bindDownloadSource(otherProfile as never, '["profile-b","tab-a"]');
    manager!.trackDownloads(session as never);
    session.emit('will-download', {}, item, source);
    item.emit('done', {}, 'completed');
    expect(manager!.getDownloadsForContents(replacement as never)).toHaveLength(
      1,
    );
    expect(manager!.getDownloadsForContents(otherProfile as never)).toEqual([]);
    jest.isolateModules(() => {
      // eslint-disable-next-line global-require
      manager = require('../main/downloads');
    });
    manager!.bindDownloadSource(replacement as never, '["profile-a","tab-a"]');
    expect(manager!.getDownloadsForContents(replacement as never)[0].name).toBe(
      'owned.txt',
    );
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

it('reports an outstanding save picker only until a destination is selected or cancelled', () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudiumbrowser-save-picker-'),
  );
  (app.getPath as jest.Mock).mockReturnValue(directory);
  (getBrowserPreferences as jest.Mock).mockReturnValue({
    askDownloadLocation: true,
  });
  let isolated!: typeof import('../main/downloads');
  jest.isolateModules(() => {
    // eslint-disable-next-line global-require
    isolated = require('../main/downloads');
  });
  const session = new EventEmitter();
  let chosen = '';
  const item = Object.assign(new EventEmitter(), {
    getFilename: () => 'report.txt',
    getSavePath: () => chosen,
    setSaveDialogOptions: jest.fn(),
    getMimeType: () => 'text/plain',
    getTotalBytes: () => 10,
    getReceivedBytes: () => 0,
    getState: () => 'progressing',
    isPaused: () => false,
    canResume: () => false,
  });
  try {
    isolated.trackDownloads(session as never);
    session.emit('will-download', {}, item);
    expect(item.setSaveDialogOptions).toHaveBeenCalledWith({
      defaultPath: path.join(directory, 'report.txt'),
    });
    expect(isolated.getDownloadHistory()[0].awaitingSaveLocation).toBe(true);
    chosen = path.join(directory, 'chosen.txt');
    item.emit('updated');
    expect(isolated.getDownloadHistory()[0]).toMatchObject({
      awaitingSaveLocation: false,
      path: chosen,
      name: 'chosen.txt',
    });
    chosen = '';
    item.emit('done', {}, 'cancelled');
    expect(isolated.getDownloadHistory()[0]).toMatchObject({
      active: false,
      awaitingSaveLocation: false,
      state: 'cancelled',
    });
  } finally {
    (getBrowserPreferences as jest.Mock).mockReturnValue({
      askDownloadLocation: false,
    });
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

it('tracks default and newly created sessions before a regular browser tab attaches', async () => {
  let isolated!: typeof import('../main/downloads');
  jest.isolateModules(() => {
    // eslint-disable-next-line global-require
    isolated = require('../main/downloads');
  });
  isolated.registerDownloadTracking();
  await Promise.resolve();
  expect(electronSession.defaultSession.on).toHaveBeenCalledWith(
    'will-download',
    expect.any(Function),
  );
  const listener = (app.on as jest.Mock).mock.calls.find(
    ([event]) => event === 'session-created',
  )![1];
  const groupSession = new EventEmitter();
  listener(groupSession);
  isolated.trackDownloads(groupSession as never);
  expect(groupSession.listenerCount('will-download')).toBe(1);
});

it('restarts saved interrupted downloads in the original login without exposing URLs or writing the old file', async () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudium-download-retry-'),
  );
  (app.getPath as jest.Mock).mockReturnValue(directory);
  const oldPath = path.join(directory, 'partial.txt');
  fs.writeFileSync(oldPath, 'partial sentinel');
  fs.writeFileSync(
    path.join(directory, 'download-history.json'),
    JSON.stringify([
      {
        id: 'retry-one',
        name: 'partial.txt',
        path: oldPath,
        mime: 'text/plain',
        startedAt: 1,
        receivedBytes: 4,
        totalBytes: 100,
        state: 'progressing',
        paused: false,
        retrySource: {
          url: 'https://example.test/file?token=fixture',
          profile: 'original-login',
        },
      },
    ]),
  );
  let isolated!: typeof import('../main/downloads');
  jest.isolateModules(() => {
    isolated = require('../main/downloads');
  });
  const originalSession = Object.assign(new EventEmitter(), {
    downloadURL: jest.fn(),
  });
  (electronSession.fromPartition as jest.Mock).mockReturnValue(originalSession);
  try {
    const history = isolated.getDownloadHistory();
    expect(history[0]).toMatchObject({
      state: 'interrupted',
      active: false,
      retryable: true,
    });
    expect(history[0]).not.toHaveProperty('retrySource');
    await isolated.performDownloadAction('retry', 'retry-one');
    expect(electronSession.fromPartition).toHaveBeenLastCalledWith(
      'persist:kudiumbrowser-original-login',
    );
    expect(originalSession.downloadURL).toHaveBeenCalledWith(
      'https://example.test/file?token=fixture',
    );
    expect(fs.readFileSync(oldPath, 'utf8')).toBe('partial sentinel');
    await expect(
      isolated.performDownloadAction('retry', 'missing'),
    ).rejects.toThrow('no longer in history');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

it('offers byte-range resume only for an unchanged partial file and refuses a replacement', async () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudium-partial-resume-'),
  );
  (app.getPath as jest.Mock).mockReturnValue(directory);
  let isolated!: typeof import('../main/downloads');
  jest.isolateModules(() => {
    isolated = require('../main/downloads');
  });
  const session = Object.assign(new EventEmitter(), {
    createInterruptedDownload: jest.fn(),
  });
  let savedPath = '';
  let state = 'progressing';
  const item = Object.assign(new EventEmitter(), {
    getFilename: () => 'partial.txt',
    getSavePath: () => savedPath,
    setSavePath: (value: string) => {
      savedPath = value;
    },
    getMimeType: () => 'text/plain',
    getTotalBytes: () => 12,
    getReceivedBytes: () => 4,
    getState: () => state,
    isPaused: () => false,
    canResume: () => false,
    getURLChain: () => ['https://fixture.test/file'],
    getETag: () => '"fixture"',
    getLastModifiedTime: () => '',
  });
  try {
    isolated.trackDownloads(session as any);
    session.emit('will-download', {}, item);
    fs.writeFileSync(savedPath, 'part');
    state = 'interrupted';
    item.emit('done', {}, state);
    const record = isolated
      .getDownloadHistory()
      .find((entry) => entry.path === savedPath)!;
    expect(record).toMatchObject({ active: false, resumable: true });
    const replacement = path.join(directory, 'replacement.txt');
    fs.writeFileSync(replacement, 'keep replacement');
    fs.unlinkSync(savedPath);
    fs.symlinkSync(replacement, savedPath);
    await expect(
      isolated.performDownloadAction('resume', record.id),
    ).rejects.toThrow('changed or replaced');
    expect(session.createInterruptedDownload).not.toHaveBeenCalled();
    expect(fs.readFileSync(replacement, 'utf8')).toBe('keep replacement');
    expect(
      isolated.getDownloadHistory().find((entry) => entry.id === record.id)!
        .resumable,
    ).toBe(false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

it('expires only old AI outputs and clears remaining AI files without deleting user files', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'managed-cleanup-'));
  (app.getPath as jest.Mock).mockReturnValue(directory);
  try {
    const now = Date.now();
    const cutoff = now - 7 * 86400000;
    const rows = ['old', 'recent', 'user', 'missing', 'changed'].map(id => {
      const folder = id === 'user' ? directory :
        path.join(directory, 'ai-downloads', 'item-' + id);
      fs.mkdirSync(folder, { recursive: true });
      const file = path.join(folder, id + '.txt');
      if (id !== 'missing') {
        fs.writeFileSync(file, 'data');
        const modified = new Date(id === 'changed' ? now + 10000 : cutoff);
        fs.utimesSync(file, modified, modified);
      }
      return {
        id, name: path.basename(file), path: file, mime: 'text/plain',
        startedAt: cutoff - 1000, endedAt: id === 'recent' || id === 'changed' ? now : cutoff,
        receivedBytes: 4, totalBytes: 4, state: 'completed', aiManaged: id !== 'user',
      };
    });
    fs.writeFileSync(path.join(directory, 'download-history.json'), JSON.stringify(rows));
    let library!: typeof import('../main/downloads');
    jest.isolateModules(() => { library = require('../main/downloads'); });
    await library.expireAIDownloads(now);
    expect(fs.existsSync(path.dirname(rows[0].path))).toBe(false);
    expect(library.getDownloadHistory().map(row => row.id)).toEqual(['recent', 'user', 'changed']);
    await expect(library.performDownloadAction('clear')).rejects.toThrow('Some AI files');
    expect(fs.existsSync(path.dirname(rows[1].path))).toBe(false);
    expect(fs.readFileSync(rows[2].path, 'utf8')).toBe('data');
    expect(fs.readFileSync(rows[4].path, 'utf8')).toBe('data');
    expect(library.getDownloadHistory().map(row => row.id)).toEqual(['changed']);
    fs.unlinkSync(rows[4].path);
    await expect(library.performDownloadAction('clear')).resolves.toEqual([]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe('download activity and recovery', () => {
  let directory: string;
  let library: typeof import('../main/downloads');
  let owner: EventEmitter & { createInterruptedDownload: jest.Mock };
  beforeEach(() => {
    jest.useFakeTimers();
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'download-activity-'));
    (app.getPath as jest.Mock).mockReturnValue(directory);
    (getBrowserPreferences as jest.Mock).mockReturnValue({ askDownloadLocation: false });
    jest.isolateModules(() => { library = require('../main/downloads'); });
    owner = Object.assign(new EventEmitter(), { createInterruptedDownload: jest.fn() });
    library.registerExtensionDownloadProfile(owner as any, 'work');
  });
  afterEach(() => {
    jest.useRealTimers();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const current = () => library.getDownloadHistory()[0];
  function transfer() {
    let saved = '';
    const item = Object.assign(new EventEmitter(), {
      getFilename: () => 'sample.txt',
      getSavePath: () => saved,
      setSavePath: (value: string) => { saved = value; },
      getMimeType: () => 'text/plain',
      getTotalBytes: () => 12,
      getReceivedBytes: jest.fn(() => 0),
      getState: jest.fn(() => 'progressing'),
      isPaused: jest.fn(() => false),
      canResume: () => true,
      getURLChain: () => ['https://fixture.test/file'],
      getETag: () => '"fixture"',
      resume: jest.fn(),
      cancel: jest.fn(),
    });
    owner.emit('will-download', {}, item);
    return item;
  }
  function interrupt() {
    const item = transfer();
    item.getReceivedBytes.mockReturnValue(4);
    item.getState.mockReturnValue('interrupted');
    fs.writeFileSync(item.getSavePath(), 'part');
    item.emit('done', {}, 'interrupted');
    return item;
  }
  it('stops spinning after idle notifications and resumes on bytes, without cancelling', () => {
    const item = transfer();
    jest.advanceTimersByTime(20000);
    item.emit('updated');
    jest.advanceTimersByTime(10000);
    expect(current()).toMatchObject({active:true, stalled:true});
    item.emit('updated');
    expect(current().stalled).toBe(true);
    item.getReceivedBytes.mockReturnValue(1);
    item.emit('updated');
    expect(current().stalled).toBeUndefined();
    expect(item.cancel).not.toHaveBeenCalled();
    item.emit('done', {}, 'completed');
    jest.advanceTimersByTime(60000);
    expect(current().stalled).toBeUndefined();
  });
  it('restores retry and removal on timeout and ignores late Electron callbacks', async () => {
    const item = interrupt();
    const {id} = current();
    await library.performDownloadAction('resume', id);
    expect(current()).toMatchObject({resuming:true, retryable:false, resumable:false});
    jest.advanceTimersByTime(15000);
    expect(current()).toMatchObject({resumeFailed:true, retryable:true, resumable:true});
    await library.performDownloadAction('remove', id);
    const event = {preventDefault:jest.fn()};
    owner.emit('will-download', event, item);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(library.getDownloadHistory()).toEqual([]);
  });
  it('offers Resume in the menu and clears the old end time on continuation', async () => {
    const item = transfer();
    item.getState.mockReturnValue('interrupted');
    item.emit('updated');
    const menuAction = () => (library.downloadMenu()[1].submenu as any[])[1];
    expect(menuAction()).toMatchObject({ label:'Resume', enabled:true });
    menuAction().click();
    expect(item.resume).toHaveBeenCalled();
    item.getReceivedBytes.mockReturnValue(4);
    fs.writeFileSync(item.getSavePath(), 'part');
    item.emit('done', {}, 'interrupted');
    expect(current().endedAt).toBeDefined();
    expect(menuAction()).toMatchObject({ label:'Resume', enabled:true });
    await library.performDownloadAction('resume', current().id);
    const restored = Object.assign(new EventEmitter(), {
      getFilename:item.getFilename, getSavePath:item.getSavePath,
      getURLChain:item.getURLChain, getReceivedBytes:item.getReceivedBytes,
      getTotalBytes:item.getTotalBytes, isPaused:item.isPaused,
      getState:item.getState, canResume:item.canResume,
      resume: () => item.getState.mockReturnValue('progressing'),
    });
    owner.emit('will-download', {preventDefault:jest.fn()}, restored);
    expect(current()).toMatchObject({state:'progressing',active:true});
    expect(current().endedAt).toBeUndefined();
    expect(menuAction().label).toBe('Pause');
  });
  it('persists acknowledged completions across restarts and keeps later files new', async () => {
    transfer().emit('done', {}, 'completed');
    const readAfterRestart = () => {
      let result: any;
      jest.isolateModules(() => { result = require('../main/downloads').getDownloadHistory(); });
      return result;
    };
    expect(readAfterRestart()[0].viewed).toBe(false);
    await library.performDownloadAction('viewed');
    jest.advanceTimersByTime(100);
    transfer().emit('done', {}, 'completed');
    expect(readAfterRestart().map((entry: any) => entry.viewed)).toEqual([false,true]);
  });
  it('does not access a destroyed download after synchronous cancellation', async () => {
    const item = transfer();
    item.cancel.mockImplementation(() => {
      item.emit('done', {}, 'cancelled');
      item.isPaused.mockImplementation(() => { throw new Error('destroyed'); });
    });
    await library.performDownloadAction('cancel', current().id);
    expect(current()).toMatchObject({active:false,state:'cancelled'});
  });
});
