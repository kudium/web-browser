import { EventEmitter } from 'events';
jest.mock('electron', () => ({
  app: { getPath: () => '/storage-test' },
  session: { defaultSession: {} },
  ipcMain: { handle: jest.fn() },
  BrowserWindow: { fromWebContents: jest.fn(), getAllWindows: () => [] },
}));
jest.mock('../main/dialogs', () => ({ showBrowserDialog: jest.fn() }));
import { BrowserWindow, ipcMain } from 'electron';
import { registerPreferences } from '../main/preferences';
import { showBrowserDialog } from '../main/dialogs';
import { getExtensionProfiles, getExtensionProfile } from '../main/extensions';
import { workspaceStorageContext } from '../main/extensionWorkspaceGroups';
import {
  measureStorage,
  measureStorageSite,
  storageReview,
  invalidateStorage,
} from '../main/siteStorage';
jest.mock('../main/extensions', () => ({
  configureExtensionToolbar: jest.fn(),
  getExtensionProfiles: jest.fn(),
  getExtensionProfile: jest.fn(),
  installedExtensionOrigins: () => ['chrome-extension://fixture'],
  extensionCatalog: () => [],
  extensionMenu: () => [],
}));
jest.mock('../main/extensionWorkspaceGroups', () => ({
  workspaceStorageContext: jest.fn(),
}));
jest.mock('../main/siteStorage', () => ({
  measureStorage: jest.fn(),
  measureStorageSite: jest.fn(),
  storageReview: jest.fn(),
  invalidateStorage: jest.fn(),
  storageMutations: new WeakSet(),
}));
let handler: (...args: any[]) => Promise<any>, event: any, profile: any;
const origin = 'https://example.com';
beforeEach(() => {
  jest.clearAllMocks();
  const owner = { isDestroyed: () => false };
  const sender = Object.assign(new EventEmitter(), {
    mainFrame: {},
    getURL: () => 'file:///trusted/settings.html',
    isDestroyed: () => false,
  });
  (BrowserWindow.fromWebContents as jest.Mock).mockReturnValue(owner);
  profile = {
    id: 'shared',
    name: 'Shared',
    revision: 1,
    owner,
    session: {
      isPersistent: () => true,
      clearData: jest.fn().mockResolvedValue(undefined),
    },
  };
  (getExtensionProfiles as jest.Mock).mockImplementation(() => [profile]);
  (getExtensionProfile as jest.Mock).mockImplementation((id) =>
    id === profile.id ? profile : undefined,
  );
  (workspaceStorageContext as jest.Mock).mockReturnValue({
    groups: [
      { id: 'atlas', name: 'Atlas' },
      { id: 'roadmap', name: 'Roadmap' },
    ],
    origins: [origin],
  });
  const report = {
    id: 'shared',
    name: 'Shared',
    groups: ['Atlas', 'Roadmap'],
    reviewId: 'review',
    diskBytes: 100,
    cacheBytes: 30,
    partial: false,
    sites: [{ origin, usageBytes: 70, cookies: 1, breakdown: [] }],
  };
  (measureStorage as jest.Mock).mockResolvedValue(report);
  (storageReview as jest.Mock).mockImplementation((_target, id) => {
    if (id !== 'review') throw new Error('Storage has changed');
    return report;
  });
  registerPreferences(undefined, (contents) => contents === sender);
  handler = (ipcMain.handle as jest.Mock).mock.calls
    .filter(([name]) => name === 'browser-preference-action')
    .at(-1)[1];
  event = { sender, senderFrame: sender.mainFrame };
});
it('counts shared sessions once and excludes private sessions', async () => {
  const alias = { ...profile, id: 'alias' },
    privateProfile = {
      ...profile,
      id: 'private',
      session: { isPersistent: () => false },
    };
  (getExtensionProfiles as jest.Mock).mockReturnValue([
    profile,
    alias,
    privateProfile,
  ]);
  const result = await handler(event, 'storage-list', 'all');
  expect(result.profiles).toHaveLength(1);
  expect(measureStorage).toHaveBeenCalledTimes(1);
  expect(measureStorage).toHaveBeenCalledWith(
    profile.session,
    expect.objectContaining({ groups: ['Atlas', 'Roadmap'] }),
    expect.any(String),
    expect.any(Function),
    false,
  );
});
it('validates detail requests and rejects results after shared groups change', async () => {
  const site = {
    origin,
    usageBytes: 70,
    cookies: 1,
    breakdown: [],
    detailsLoaded: true,
  };
  (measureStorageSite as jest.Mock).mockResolvedValueOnce(site);
  expect(
    await handler(event, 'storage-site', 'shared', {
      reviewId: 'review',
      origin,
    }),
  ).toEqual({ kind: 'storage-site', site });
  expect(measureStorageSite).toHaveBeenCalledWith(
    profile.session,
    'review',
    origin,
  );
  for (const request of [
    { reviewId: 'review' },
    { reviewId: 'review', origin: 'file:///private' },
    { reviewId: 'review', origin: origin + '/path' },
  ])
    await expect(
      handler(event, 'storage-site', 'shared', request),
    ).rejects.toThrow('Invalid');
  await expect(
    handler(event, 'storage-site', 'all', { reviewId: 'review', origin }),
  ).rejects.toThrow('Invalid');
  let finish!: (value: any) => void;
  (measureStorageSite as jest.Mock).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = handler(event, 'storage-site', 'shared', {
    reviewId: 'review',
    origin,
  });
  (workspaceStorageContext as jest.Mock).mockReturnValue({
    groups: [{ id: 'changed', name: 'Changed' }],
    origins: [origin],
  });
  finish(site);
  await expect(pending).rejects.toThrow('groups changed');
});
it('requires confirmation, lists affected groups and scopes cache clearing to a reviewed site', async () => {
  (showBrowserDialog as jest.Mock).mockResolvedValueOnce({ response: 0 });
  const request = { kind: 'cache', reviewId: 'review', origin };
  expect(
    await handler(event, 'storage-clear', 'shared', request),
  ).toMatchObject({ cleared: false });
  expect(profile.session.clearData).not.toHaveBeenCalled();
  expect(showBrowserDialog).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      detail: expect.stringContaining('Atlas, Roadmap'),
    }),
  );
  (showBrowserDialog as jest.Mock).mockResolvedValueOnce({ response: 1 });
  await handler(event, 'storage-clear', 'shared', request);
  expect(profile.session.clearData).toHaveBeenCalledWith({
    dataTypes: ['cache'],
    origins: [origin],
    originMatchingMode: 'origin-in-all-contexts',
  });
  expect(invalidateStorage).toHaveBeenCalledWith(profile.session);
});
it('preserves extension origins for whole-profile site-data clearing', async () => {
  (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 1 });
  await handler(event, 'storage-clear', 'shared', {
    kind: 'data',
    reviewId: 'review',
  });
  expect(profile.session.clearData).toHaveBeenCalledWith(
    expect.objectContaining({
      excludeOrigins: ['chrome-extension://fixture'],
      dataTypes: expect.arrayContaining([
        'cache',
        'cookies',
        'localStorage',
        'indexedDB',
        'serviceWorkers',
      ]),
    }),
  );
});
it('rejects untrusted, stale, foreign and non-website clear requests', async () => {
  await expect(
    handler({ ...event, senderFrame: {} }, 'storage-list', 'all'),
  ).rejects.toThrow('Untrusted');
  for (const candidate of [
    'file:///private',
    'chrome-extension://fixture',
    'https://user:secret@example.com',
    'https://foreign.example',
  ])
    await expect(
      handler(event, 'storage-clear', 'shared', {
        kind: 'data',
        reviewId: 'review',
        origin: candidate,
      }),
    ).rejects.toThrow();
  await expect(
    handler(event, 'storage-clear', 'shared', {
      kind: 'data',
      reviewId: 'stale',
      origin,
    }),
  ).rejects.toThrow('Storage has changed');
  await expect(
    handler(event, 'storage-clear', 'all', {
      kind: 'data',
      reviewId: 'review',
    }),
  ).rejects.toThrow('Invalid');
  expect(profile.session.clearData).not.toHaveBeenCalled();
});
it('rejects late consent after shared-group membership changes or access is locked', async () => {
  let finish!: (result: any) => void;
  (showBrowserDialog as jest.Mock).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = handler(event, 'storage-clear', 'shared', {
    kind: 'data',
    reviewId: 'review',
    origin,
  });
  (workspaceStorageContext as jest.Mock).mockReturnValue({
    groups: [{ id: 'other', name: 'Other' }],
    origins: [origin],
  });
  finish({ response: 1 });
  await expect(pending).rejects.toThrow('groups changed');
  expect(profile.session.clearData).not.toHaveBeenCalled();
  (workspaceStorageContext as jest.Mock).mockImplementation(() => {
    throw new Error('Locked');
  });
  const report = await handler(event, 'storage-list', 'all');
  expect(report.profiles).toEqual([]);
  expect(report.notices[0]).toContain('Unlock');
});
