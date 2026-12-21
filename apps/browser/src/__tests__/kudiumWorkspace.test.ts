/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { app } from 'electron';
import {
  chatFolder,
  workspaceFolder,
  sharedFolder,
  changeWorkspaceOptions,
  workspaceOptions,
  workspaceInfo,
  workspaceLocation,
  processingFolder,
  finishProcessing,
  managedDownloadDirectory,
} from '../main/kudiumWorkspace';
import { aiDownloadPath, keepAIDownload } from '../main/aiDownloadFiles';
jest.mock('electron', () => ({ app: { getPath: jest.fn() } }));
jest.mock('../main/passwordManager/documents', () => ({
  extractDocument: jest.fn(),
}));
let root: string;
beforeEach(() => {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-managed-')),
  );
  (app.getPath as jest.Mock).mockImplementation((name: string) =>
    name === 'temp' ? root : path.join(root, 'userData'),
  );
  fs.mkdirSync(path.join(root, 'userData'));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});
it('separates browser, group, shared, chat and private files without accepting raw folder names', async () => {
  const group = '../../elsewhere';
  const folders = [
    workspaceFolder(null, 'Files'),
    workspaceFolder(group, 'Files'),
    workspaceFolder('other', 'Files'),
    sharedFolder(),
    chatFolder(group, 'a'),
    chatFolder(group, 'b'),
  ];
  expect(new Set(folders).size).toBe(6);
  for (const folder of folders) {
    expect(folder.startsWith(workspaceLocation() + path.sep)).toBe(true);
    expect(fs.statSync(folder).mode & 0o077).toBe(0);
  }
  expect(workspaceFolder(group, 'Files')).toBe(folders[1]);
  const temp = chatFolder(group, 'a', path.join(root, 'private'));
  expect(temp.startsWith(workspaceLocation())).toBe(false);
  fs.writeFileSync(path.join(folders[1], 'demo.txt'), 'hello');
  fs.symlinkSync(folders[1], path.join(folders[0], 'link'));
  const result = await workspaceInfo(true, [
    { id: group, name: 'Renamed group' },
  ]);
  expect(result.usage).toEqual(
    expect.arrayContaining([
      { name: 'Renamed group', bytes: 5 },
      { name: 'Browser', bytes: 0 },
    ]),
  );
});
it('rejects redirected ancestors and never treats generated files as temporary downloads', () => {
  const file = aiDownloadPath('report.txt', false, 'g');
  const folder = managedDownloadDirectory(file).files();
  expect(() =>
    managedDownloadDirectory(path.join(folder, 'item-fake', 'test')),
  ).toThrow('outside');
  const groups = path.join(workspaceLocation(), 'Groups');
  fs.renameSync(groups, groups + '-old');
  fs.symlinkSync(groups + '-old', groups);
  expect(() => managedDownloadDirectory(file)).toThrow('unavailable');
  expect(() => workspaceFolder('g', 'Files')).toThrow('unavailable');
});
it('keeps group downloads alongside existing documents without replacing them', async () => {
  const file = aiDownloadPath('report.txt', false, 'group');
  fs.writeFileSync(file, 'fresh');
  const destination = workspaceFolder('group', 'Files');
  fs.writeFileSync(path.join(destination, 'report.txt'), 'original');
  const record = {
    id: 'test',
    aiManaged: true,
    path: file,
    name: 'report.txt',
    startedAt: 1,
    mime: 'text/plain',
    state: 'completed' as const,
    receivedBytes: 5,
    totalBytes: 5,
    paused: false,
  };
  const commit = jest.fn();
  await keepAIDownload(record, commit);
  expect(commit).toHaveBeenCalledWith(path.join(destination, 'report (1).txt'));
  expect(fs.readFileSync(path.join(destination, 'report.txt'), 'utf8')).toBe(
    'original',
  );
  expect(fs.readFileSync(commit.mock.calls[0][0], 'utf8')).toBe('fresh');
  await expect(
    keepAIDownload(record, () => {
      throw new Error('storage full');
    }),
  ).rejects.toThrow('storage full');
  expect(fs.readdirSync(destination)).toHaveLength(2);
});
it('persists only supported retention and access choices', () => {
  expect(workspaceOptions()).toEqual({ retentionDays: 7, groupAccess: 'ask' });
  changeWorkspaceOptions({ retentionDays: 30 });
  changeWorkspaceOptions({ groupAccess: 'off' });
  expect(() => changeWorkspaceOptions({ retentionDays: 0 } as any)).toThrow();
  expect(() =>
    changeWorkspaceOptions({ groupAccess: 'allow' } as any),
  ).toThrow();
  expect(workspaceOptions()).toEqual({ retentionDays: 30, groupAccess: 'off' });
});
it('discards only the finished task’s processing files', async () => {
  const a = new AbortController(),
    b = new AbortController();
  const dir = processingFolder(a, null),
    other = processingFolder(b, null);
  expect(processingFolder(a, null)).toBe(dir);
  expect(processingFolder(a, 'g')).not.toBe(dir);
  fs.writeFileSync(path.join(dir, 'work.txt'), 'intermediate');
  const saved = workspaceFolder(null, 'Files');
  fs.symlinkSync(saved, path.join(dir, 'saved'));
  await finishProcessing(a);
  expect(fs.existsSync(dir)).toBe(false);
  expect(fs.existsSync(other)).toBe(true);
  expect(fs.existsSync(saved)).toBe(true);
  await finishProcessing(b);
});
