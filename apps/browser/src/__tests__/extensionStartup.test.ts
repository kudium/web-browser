jest.mock('../main/extensionPrivacy', () => ({ ...jest.requireActual('../main/extensionPrivacy'), attachExtensionPrivacy: jest.fn() }));
jest.mock('../main/extensionDownloads', () => ({ attachExtensionDownloads: jest.fn() }));
jest.mock('../main/extensionTopSites', () => ({ attachExtensionTopSites: jest.fn() }));
import { EventEmitter } from 'events';
jest.mock('../main/extensionSidePanels', () => ({ attachExtensionSidePanels: jest.fn() }));
jest.mock('../main/extensionBrowserAPIs', () => ({ attachExtensionBrowserAPIs: jest.fn() }));
jest.mock('../main/sharedExtensionStorage', () => ({
  configureSharedExtensionStorageSession: jest.fn(),
  attachSharedExtensionStorage: jest.fn(),
}));
import fs from 'fs';
import { waitFor } from '@testing-library/react';
import { BITWARDEN_EXTENSION } from '../browser/extensionRecommendations';
import { installChromeWebStore } from 'electron-chrome-web-store';
import { applyExtensions, extensionMenu } from '../main/extensions';

jest.mock('electron', () => ({
  app: { getPath: () => '/extension-startup' },
  session: { defaultSession: {} },
}));
jest.mock('../main/dialogs', () => ({ showBrowserDialog: jest.fn() }));
jest.mock('electron-chrome-extensions', () => ({
  ElectronChromeExtensions: Object.assign(jest.fn(), {
    handleCRXProtocol: jest.fn(),
  }),
}));
jest.mock('electron-chrome-web-store', () => ({
  installChromeWebStore: jest.fn(() => Promise.resolve()),
  updateExtensions: jest.fn(),
}));
jest.mock('fs', () => ({
  writeFileSync: jest.fn(),
  renameSync: jest.fn(),
  mkdirSync: jest.fn(),
  readFileSync: jest.fn(() =>
    JSON.stringify([
      {
        id: 'test',
        path: '/test',
        name: 'Test',
        enabled: true,
        scope: 'all',
        profiles: [],
        excluded: [],
      },
      {
        id: 'broken',
        path: '/broken',
        name: 'Broken',
        enabled: true,
        scope: 'all',
        profiles: [],
        excluded: [],
      },
    ])),
}));

test('concurrent startup loads each extension once per group with no overlap and preserves failures', async () => {
  let activeLoads = 0;
  let peakLoads = 0;
  const owner = { id: 1 } as any;
  const createSession = () => {
    const loaded: { id: string; path: string }[] = [];
    const events = new EventEmitter();
    const extensions = Object.assign(events, {
      getAllExtensions: jest.fn(() => loaded),
      loadExtension: jest.fn(async (path: string) => {
        activeLoads += 1;
        peakLoads = Math.max(peakLoads, activeLoads);
        await Promise.resolve();
        activeLoads -= 1;
        if (path === '/broken') throw new Error('Invalid manifest');
        loaded.push({ id: 'test', path });
        events.emit('extension-loaded', {}, { id: 'test', path, name: 'Test' });
      }),
    });
    return { extensions, serviceWorkers: new EventEmitter() };
  };
  const first = createSession();
  const second = createSession();
  const timer = jest
    .spyOn(global, 'setInterval')
    .mockReturnValue({ unref: jest.fn() } as any);
  try {
    await Promise.all([
      applyExtensions(first as any, 'first', 'First', owner),
      applyExtensions(second as any, 'second', 'Second', owner),
      applyExtensions(first as any, 'first', 'First', owner),
    ]);
    expect(peakLoads).toBe(1);
    expect(fs.writeFileSync).not.toHaveBeenCalled();
    expect(first.extensions.getAllExtensions).toHaveBeenCalledTimes(1);
    expect(second.extensions.getAllExtensions).toHaveBeenCalledTimes(1);
    expect(first.extensions.loadExtension.mock.calls).toEqual([
      ['/test'],
      ['/broken'],
    ]);
    expect(second.extensions.loadExtension.mock.calls).toEqual([
      ['/test'],
      ['/broken'],
    ]);
    const broken = extensionMenu(owner).find(
      (entry) => entry.label === 'Broken'
    )!;
    expect(broken.submenu).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'View Errors in First…' }),
        expect.objectContaining({ label: 'View Errors in Second…' }),
      ])
    );
  } finally {
    timer.mockRestore();
  }
});

test('startup rejects changed package identity without rewriting the saved catalog', async () => {
  const owner = { id: 2 } as any;
  const loaded = new Map<string, any>();
  const extensions = Object.assign(new EventEmitter(), {
    getAllExtensions: () => [...loaded.values()],
    removeExtension: jest.fn((id: string) => loaded.delete(id)),
    loadExtension: jest.fn(async (path: string) => {
      if (path === '/broken') throw new Error('Invalid manifest');
      const extension = { id: 'unexpected', path, name: 'Unexpected' };
      loaded.set(extension.id, extension);
      extensions.emit('extension-loaded', {}, extension);
      return extension;
    }),
  });
  const timer = jest
    .spyOn(global, 'setInterval')
    .mockReturnValue({ unref: jest.fn() } as any);
  (fs.writeFileSync as jest.Mock).mockClear();
  try {
    await applyExtensions(
      { extensions, serviceWorkers: new EventEmitter() } as any,
      'changed-startup',
      'Changed startup',
      owner
    );
    expect(loaded.size).toBe(0);
    expect(extensions.removeExtension).toHaveBeenCalledWith('unexpected');
    expect(fs.writeFileSync).not.toHaveBeenCalled();
    const entry = extensionMenu(owner).find((item) => item.label === 'Test')!;
    expect(entry.submenu).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'View Errors in Changed startup…' }),
      ])
    );
  } finally {
    timer.mockRestore();
  }
});


test('the empty extension menu suggests Bitwarden without starting installation or network work', async () => {
  const reader = fs.readFileSync as jest.Mock;
  const previous = reader.getMockImplementation();
  reader.mockReturnValue('[]');
  const owner = {id: 3, isDestroyed: () => false, webContents: {send: jest.fn()}} as any;
  const extensions = Object.assign(new EventEmitter(), {
    getAllExtensions: () => [], loadExtension: jest.fn(),
  });
  try {
    await applyExtensions({extensions, serviceWorkers: new EventEmitter()} as any, 'empty-profile', 'Empty', owner);
    (installChromeWebStore as jest.Mock).mockClear();
    const menu = extensionMenu(owner);
    const suggestion = menu.find(entry => entry.label === 'Suggested: Bitwarden…')!;
    expect(suggestion.enabled).toBe(true);
    expect(owner.webContents.send).not.toHaveBeenCalled();
    expect(installChromeWebStore).not.toHaveBeenCalled();
    expect(extensions.loadExtension).not.toHaveBeenCalled();
    (suggestion.click as any)();
    await waitFor(() => expect(owner.webContents.send).toHaveBeenCalledWith('browser-tab-request', {
      action: 'store', profileId: 'empty-profile', url: BITWARDEN_EXTENSION.url,
    }));
    reader.mockReturnValue(JSON.stringify([{id: 'disabled', path: '/disabled', name: 'Disabled', enabled: false, scope: 'all', profiles: [], excluded: []}]));
    expect(extensionMenu(owner).some(entry => entry.label === 'Suggested: Bitwarden…')).toBe(false);
    expect(installChromeWebStore).not.toHaveBeenCalled();
  } finally {
    reader.mockImplementation(previous);
  }
});
