import { EventEmitter } from 'events';
import fs from 'fs';
import { app, ipcMain, BrowserWindow, dialog } from 'electron';
import { defaultPreferences, preferenceControls } from '../browser/preferences';
import { showBrowserDialog } from '../main/dialogs';
import { getExtensionProfile, getExtensionProfiles } from '../main/extensions';
import { BITWARDEN_EXTENSION } from '../browser/extensionRecommendations';
import {
  applyBrowserPreferences,
  getBrowserPreferences,
  updateBrowserPreferences,
  validatePreferences,
  migrateFavoritesLayout,
  registerPreferences,
  onBrowserPreferencesChanged,
} from '../main/preferences';

jest.mock('../main/extensions', () => ({
  configureExtensionToolbar: jest.fn(),
  extensionMenu: () => [],
  getExtensionProfiles: jest.fn(() => []),
  getExtensionProfile: jest.fn(),
  installedExtensionOrigins: () => ['chrome-extension://safe'],
}));

test('Favorites layout is a validated Appearance setting persisted in the config file', () => {
  expect(defaultPreferences.favoritesLayout).toBe('auto');
  expect(validatePreferences({ favoritesLayout: 'auto' })).toEqual({ favoritesLayout: 'auto' });
  expect(preferenceControls.find(control => control.key === 'favoritesLayout')).toMatchObject({ section: 'appearance', kind: 'select' });
  expect(() => validatePreferences({ favoritesLayout: 'grid' } as any)).toThrow('Invalid preference');
  const location = jest.spyOn(app, 'getPath').mockReturnValue('/favorites-layout-preferences');
  const read = jest.spyOn(fs, 'readFileSync').mockReturnValue('{}');
  const write = jest.spyOn(fs, 'writeFileSync');
  try {
    expect(migrateFavoritesLayout('list').favoritesLayout).toBe('list');
    expect(JSON.parse(String(write.mock.calls.at(-1)![1])).favoritesLayout).toBe('list');
    updateBrowserPreferences({ favoritesLayout: 'icons' });
    expect(migrateFavoritesLayout('list').favoritesLayout).toBe('icons');
    expect(getBrowserPreferences().favoritesLayout).toBe('icons');
  } finally { location.mockRestore(); read.mockRestore(); write.mockRestore(); }
});

test('legacy Favorites layout never overrides an existing file preference', () => {
  const location = jest.spyOn(app, 'getPath').mockReturnValue('/favorites-layout-configured');
  const read = jest.spyOn(fs, 'readFileSync').mockReturnValue('{"favoritesLayout":"icons","favoritesLayoutVersion":1}');
  try { expect(migrateFavoritesLayout('list').favoritesLayout).toBe('icons'); }
  finally { location.mockRestore(); read.mockRestore(); }
});

test('the old saved Icons default becomes Automatic once, then Icons is kept as a choice', () => {
  const location = jest.spyOn(app, 'getPath').mockReturnValue('/favorites-layout-old-default');
  const read = jest.spyOn(fs, 'readFileSync').mockReturnValue('{"favoritesLayout":"icons"}');
  const write = jest.spyOn(fs, 'writeFileSync');
  try {
    expect(getBrowserPreferences().favoritesLayout).toBe('auto');
    updateBrowserPreferences({ favoritesLayout: 'icons' });
    const saved = String(write.mock.calls.at(-1)![1]);
    expect(JSON.parse(saved)).toMatchObject({ favoritesLayout: 'icons', favoritesLayoutVersion: 1 });
    location.mockReturnValue('/favorites-layout-after-restart'); read.mockReturnValue(saved);
    expect(getBrowserPreferences().favoritesLayout).toBe('icons');
    location.mockReturnValue('/favorites-layout-old-list'); read.mockReturnValue('{"favoritesLayout":"list"}');
    expect(getBrowserPreferences().favoritesLayout).toBe('list');
  } finally { location.mockRestore(); read.mockRestore(); write.mockRestore(); }
});

test('Activity sounds default off and retire existing chime preferences', () => {
  expect(defaultPreferences.activitySound).toBe(false);
  expect(defaultPreferences.activitySoundName).toBe('system');
  const location = jest.spyOn(app, 'getPath').mockReturnValue('/retired-activity-chime');
  const read = jest.spyOn(fs, 'readFileSync').mockReturnValue(
    JSON.stringify({ activitySound: true, activitySoundName: 'chime' })
  );
  try {
    expect(getBrowserPreferences()).toMatchObject({ activitySound: false, activitySoundName: 'system' });
    expect(updateBrowserPreferences({ activitySound: true })).toMatchObject({ activitySound: true, activitySoundName: 'system' });
  } finally {
    read.mockRestore();
    location.mockRestore();
  }
});


test('a retired reminder schedule from an older profile is ignored', () => {
  expect(validatePreferences({ todoReminders: { enabled: true } } as any)).toEqual({});
});

test('Preview tabs is an opt-in Appearance setting with persisted boolean validation', () => {
  expect(defaultPreferences.horizontalTabPreviews).toBe(false);
  expect(preferenceControls.find(control=>control.key==='horizontalTabPreviews')).toEqual(expect.objectContaining({section:'appearance',title:'Preview tabs',kind:'toggle'}));
  expect(()=>validatePreferences({horizontalTabPreviews:'yes'} as any)).toThrow('Invalid preference');
  updateBrowserPreferences({horizontalTabPreviews:true});
  expect(getBrowserPreferences().horizontalTabPreviews).toBe(true);
  updateBrowserPreferences({horizontalTabPreviews:false});
});

test('hover previews are an independent opt-in Appearance preference', () => {
  expect(defaultPreferences.hoverTabPreviews).toBe(false);
  expect(preferenceControls.find(control=>control.key==='hoverTabPreviews')).toEqual(expect.objectContaining({section:'appearance',title:'Preview tabs on hover',kind:'toggle'}));
  expect(()=>validatePreferences({hoverTabPreviews:'yes'} as any)).toThrow('Invalid preference');
  updateBrowserPreferences({hoverTabPreviews:true,horizontalTabPreviews:false});
  expect(getBrowserPreferences().hoverTabPreviews).toBe(true);
  expect(getBrowserPreferences().horizontalTabPreviews).toBe(false);
  updateBrowserPreferences({hoverTabPreviews:false});
});

test('link nesting defaults on and persists the user choice through shared preferences', () => {
  expect(defaultPreferences.nestedLinkTabs).toBe(true);
  expect(preferenceControls.find(control => control.key === 'nestedLinkTabs')).toEqual(
    expect.objectContaining({ section: 'appearance', title: 'Nest opened links', kind: 'toggle' }),
  );
  expect(() => validatePreferences({ nestedLinkTabs: 'yes' } as any)).toThrow('Invalid preference');
  updateBrowserPreferences({ nestedLinkTabs: false });
  expect(getBrowserPreferences().nestedLinkTabs).toBe(false);
  updateBrowserPreferences({ nestedLinkTabs: true });
});

it('validates and persists compact group and folder-preview preferences', () => {
  expect(() =>
    validatePreferences({ tabDisplayMode: 'floating' } as any)
  ).toThrow('Invalid preference');
  expect(() =>
    validatePreferences({ folderHoverPreviews: 'yes' } as any)
  ).toThrow('Invalid preference');
  updateBrowserPreferences({
    tabDisplayMode: 'click',
    folderHoverPreviews: false,
  });
  expect(getBrowserPreferences()).toEqual(
    expect.objectContaining({
      tabDisplayMode: 'click',
      folderHoverPreviews: false,
    })
  );
  updateBrowserPreferences({
    tabDisplayMode: 'horizontal',
    folderHoverPreviews: true,
  });
});

it('validates and persists address bar placement and extension visibility', () => {
  expect(() =>
    validatePreferences({ addressBarPlacement: 'floating' } as any)
  ).toThrow('Invalid preference');
  expect(() =>
    validatePreferences({ addressBarExtensionsExpanded: 'yes' } as any)
  ).toThrow('Invalid preference');
  updateBrowserPreferences({
    addressBarPlacement: 'header',
    addressBarExtensionsExpanded: false,
  });
  expect(getBrowserPreferences()).toEqual(
    expect.objectContaining({
      addressBarPlacement: 'header',
      addressBarExtensionsExpanded: false,
    })
  );
  updateBrowserPreferences({
    addressBarPlacement: 'sidebar',
    addressBarExtensionsExpanded: true,
  });
  updateBrowserPreferences({ addressBarPlacement: 'page' });
  expect(getBrowserPreferences().addressBarPlacement).toBe('page');
  updateBrowserPreferences({ addressBarPlacement: 'sidebar' });
});

it('validates and persists explicit extension pin order, including hide-all and reset', () => {
  expect(
    validatePreferences({ extensionToolbarOrder: ['b', 'a', 'b'] })
  ).toEqual({ extensionToolbarOrder: ['b', 'a'] });
  expect(() =>
    validatePreferences({ extensionToolbarOrder: ['../escape'] })
  ).toThrow('Invalid extension');
  expect(() =>
    validatePreferences({ extensionToolbarOrder: Array(257).fill('a') })
  ).toThrow('Invalid extension');
  updateBrowserPreferences({ extensionToolbarOrder: [] });
  expect(getBrowserPreferences().extensionToolbarOrder).toEqual([]);
  updateBrowserPreferences({ extensionToolbarOrder: ['b', 'a'] });
  expect(getBrowserPreferences().extensionToolbarOrder).toEqual(['b', 'a']);
  updateBrowserPreferences({ extensionToolbarOrder: null });
  expect(getBrowserPreferences().extensionToolbarOrder).toBeNull();
});
jest.mock('fs', () => {
  let saved = '{}';
  const history = new Map<string, string>();
  return {
    readFileSync: (file: string) => file.endsWith('browser-config-history.json') ? history.get(file) ?? '[]' : saved,
    writeFileSync: (file: string, value: string) => {
      if (file.endsWith('browser-config-history.json.tmp')) history.set(file.slice(0, -4), value);
      else saved = value;
    },
    mkdirSync: jest.fn(),
    renameSync: jest.fn(),
  };
});
jest.mock('../main/browserProtection', () => ({
  applyProtectionStyles: jest.fn(),
  browserProtection: () => ({status:()=>({phase:'ready',available:true}),block:()=>false,count:()=>0,reset:()=>{}}),
}));
jest.mock('../main/dialogs', () => ({
  ...jest.requireActual('../main/dialogs'),
  showBrowserDialog: jest.fn(),
}));
jest.mock('electron', () => ({
  app: { getPath: () => '/preferences-test' },
  session: {
    defaultSession: { availableSpellCheckerLanguages: ['en-US', 'fr'] },
  },
  dialog: {
    showErrorBox: jest.fn(),
    showMessageBox: jest.fn(),
    showOpenDialog: jest.fn(),
  },
  ipcMain: { handle: jest.fn() },
  BrowserWindow: {
    getAllWindows: jest.fn(() => []),
    fromWebContents: jest.fn(),
  },
}));
it('persists validated preferences and applies live settings to existing views', () => {
  const contents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    setZoomFactor: jest.fn(),
    setVisualZoomLevelLimits: jest.fn().mockResolvedValue(undefined),
    getURL: () => 'https://example.com',
    session: {
      setSpellCheckerEnabled: jest.fn(),
      setSpellCheckerLanguages: jest.fn(),
    },
  });
  applyBrowserPreferences(contents as any);
  for (let index = 0; index < 20; index++) applyBrowserPreferences(contents as any);
  expect(contents.listenerCount('destroyed')).toBe(1);
  expect(contents.setVisualZoomLevelLimits).toHaveBeenCalledWith(1, 5);
  updateBrowserPreferences({
    searchEngine: 'google',
    zoom: 1.25,
    spellcheck: false,
    spellcheckLanguage: 'fr',
    permissions: 'block',
  });
  expect(contents.setZoomFactor).toHaveBeenLastCalledWith(1.25);
  expect(contents.session.setSpellCheckerEnabled).toHaveBeenLastCalledWith(
    false
  );
  expect(contents.session.setSpellCheckerLanguages).toHaveBeenLastCalledWith([
    'fr',
  ]);
  expect(getBrowserPreferences()).toMatchObject({
    searchEngine: 'google',
    permissions: 'block',
  });
  expect(() => validatePreferences({ zoom: 99 })).toThrow();
  expect(() => validatePreferences({ permissions: 'allow' } as any)).toThrow();
  expect(() =>
    validatePreferences({ downloadDirectory: '/arbitrary' })
  ).toThrow();
  expect(() =>
    validatePreferences({ spellcheckLanguage: 'unsupported' })
  ).toThrow();
  contents.emit('destroyed');
  contents.setZoomFactor.mockClear();
  updateBrowserPreferences({ zoom: 1 });
  expect(contents.setZoomFactor).not.toHaveBeenCalled();
});

it('does not apply preferences or add listeners to destroyed native contents', () => {
  const contents = Object.assign(new EventEmitter(), { isDestroyed: () => true });
  Object.defineProperty(contents, 'session', { get: () => { throw new TypeError('Object has been destroyed'); } });
  expect(() => applyBrowserPreferences(contents as any)).not.toThrow();
  expect(contents.listenerCount('destroyed')).toBe(0);
});

it('requires confirmation and keeps extension origins when clearing one profile', async () => {
  const owner = {} as any;
  const contents = Object.assign(new EventEmitter(), {
    mainFrame: {},
    getURL: () => 'file:///trusted/index.html',
    isDestroyed: () => false,
  }) as any;
  (BrowserWindow.fromWebContents as jest.Mock).mockReturnValue(owner);
  const clearData = jest.fn().mockResolvedValue(undefined);
  const profile = { id: 'a', name: 'Account A', owner, session: { clearData } };
  (getExtensionProfile as jest.Mock).mockImplementation((id) =>
    id === 'a' ? profile : undefined
  );
  registerPreferences(undefined, (sender) => sender === contents);
  const handler = (ipcMain.handle as jest.Mock).mock.calls.find(
    (call) => call[0] === 'browser-preference-action'
  )[1];
  const event = { sender: contents, senderFrame: contents.mainFrame };
  (showBrowserDialog as jest.Mock).mockResolvedValueOnce({ response: 0 });
  await handler(event, 'clear-data', 'a');
  expect(clearData).not.toHaveBeenCalled();
  (showBrowserDialog as jest.Mock).mockResolvedValueOnce({ response: 1 });
  await handler(event, 'clear-data', 'a');
  expect(clearData).toHaveBeenCalledWith({
    dataTypes: ['cookies', 'localStorage', 'indexedDB', 'serviceWorkers'],
    excludeOrigins: ['chrome-extension://safe'],
  });
  await expect(
    handler({ ...event, senderFrame: {} }, 'clear-data', 'a')
  ).rejects.toThrow('Untrusted');
});

it('persists custom engines and rejects deleting the active default without a replacement', () => {
  const custom = {
    id: 'custom-search',
    name: 'Custom Search',
    url: 'https://example.com/search?q=%s',
  };
  updateBrowserPreferences({
    searchEngines: [custom],
    searchEngine: custom.id,
  });
  expect(getBrowserPreferences().searchEngines).toEqual([custom]);
  expect(getBrowserPreferences().searchEngine).toBe(custom.id);
  expect(() =>
    updateBrowserPreferences({ searchEngines: [{ ...custom, id: 'another' }] })
  ).toThrow('default search engine');
  expect(getBrowserPreferences().searchEngine).toBe(custom.id);
});

it('validates and persists custom sleeping-tab preferences', () => {
  const patch = {
    discardAfterMinutes: 47,
    keepPinnedTabsAwake: true,
    keepFavoriteTabsAwake: true,
    discardExcludedSites: ['https://Example.com/path'],
  };
  updateBrowserPreferences(patch);
  expect(getBrowserPreferences()).toMatchObject({
    ...patch,
    discardExcludedSites: ['example.com'],
  });
  [0, -1, 1441, 1.5, NaN].forEach((discardAfterMinutes) => {
    expect(() => validatePreferences({ discardAfterMinutes })).toThrow();
  });
  expect(() =>
    validatePreferences({
      discardExcludedSites: ['https://user:password@example.com'],
    })
  ).toThrow();
});

it('persists sync consent and category selections without claiming a cloud connection', () => {
  updateBrowserPreferences({
    cloudSync: {
      enabled: true,
      provider: 'icloud',
      categories: {
        workspace: true,
        openTabs: false,
        preferences: true,
        passwords: true,
      },
    },
  });
  expect(getBrowserPreferences().cloudSync).toEqual({
    enabled: false,
    provider: 'kudiumbrowser',
    icloud: true,
    categories: {
      workspace: true,
      openTabs: false,
      preferences: true,
      passwords: true,
      notes: true,
      personalData: false,
    },
  });
  expect(() =>
    validatePreferences({
      cloudSync: {
        enabled: true,
        provider: 'icloud',
        categories: {
          workspace: false,
          openTabs: false,
          preferences: false,
          passwords: false,
        },
      },
    })
  ).toThrow('Select at least');
});

it('broadcasts preference changes only to live trusted app windows', () => {
  const sender = { mainFrame: {}, send: jest.fn() } as any;
  const external = { send: jest.fn() } as any;
  const closed = { send: jest.fn() } as any;
  (BrowserWindow.getAllWindows as jest.Mock).mockReturnValue([
    { webContents: sender, isDestroyed: () => false },
    { webContents: external, isDestroyed: () => false },
    { webContents: closed, isDestroyed: () => true },
  ]);
  registerPreferences(
    undefined,
    (contents) => contents === sender || contents === closed
  );
  try {
    updateBrowserPreferences({ showExtensionIcons: false });
    expect(sender.send).toHaveBeenCalledWith(
      'browser-preferences-changed',
      expect.objectContaining({ showExtensionIcons: false })
    );
    expect(external.send).not.toHaveBeenCalled();
    expect(closed.send).not.toHaveBeenCalled();
  } finally {
    (BrowserWindow.getAllWindows as jest.Mock).mockReturnValue([]);
  }
});

it('keeps concurrent edits when a directory picker completes and rejects late closed-owner results', async () => {
  const sender = Object.assign(new EventEmitter(), {
    mainFrame: {},
    getURL: () => 'file:///trusted/index.html',
    isDestroyed: () => false,
  }) as any;
  const owner = {};
  let available = true;
  (BrowserWindow.fromWebContents as jest.Mock).mockImplementation(() =>
    available ? owner : null
  );
  registerPreferences(undefined, (contents) => contents === sender);
  const handler = (ipcMain.handle as jest.Mock).mock.calls
    .filter(([name]) => name === 'browser-preference-action')
    .at(-1)[1];
  const event = { sender, senderFrame: sender.mainFrame };
  let finish: (value: any) => void = () => {};
  (dialog.showOpenDialog as jest.Mock).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const picking = handler(event, 'choose-download-directory');
  updateBrowserPreferences({ showExtensionIcons: true });
  finish({ canceled: false, filePaths: ['/chosen-downloads'] });
  expect(await picking).toMatchObject({
    downloadDirectory: '/chosen-downloads',
    showExtensionIcons: true,
  });
  const closing = handler(event, 'choose-download-directory');
  available = false;
  finish({ canceled: false, filePaths: ['/stale-downloads'] });
  await expect(closing).rejects.toThrow('Untrusted');
  expect(getBrowserPreferences().downloadDirectory).toBe('/chosen-downloads');
});

it('rejects late destructive consent when its profile has been released', async () => {
  const sender = Object.assign(new EventEmitter(), {
    mainFrame: {},
    getURL: () => 'file:///trusted/index.html',
    isDestroyed: () => false,
  }) as any;
  const owner = {};
  (BrowserWindow.fromWebContents as jest.Mock).mockReturnValue(owner);
  const profile = {
    id: 'late',
    name: 'Late',
    owner,
    session: { clearData: jest.fn() },
  };
  (getExtensionProfile as jest.Mock).mockReturnValue(profile);
  registerPreferences(undefined, (contents) => contents === sender);
  const handler = (ipcMain.handle as jest.Mock).mock.calls
    .filter(([name]) => name === 'browser-preference-action')
    .at(-1)[1];
  let finish: (value: any) => void = () => {};
  (showBrowserDialog as jest.Mock).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const pending = handler(
    { sender, senderFrame: sender.mainFrame },
    'clear-data',
    'late'
  );
  (getExtensionProfile as jest.Mock).mockReturnValue(undefined);
  finish({ response: 1 });
  await expect(pending).rejects.toThrow('no longer available');
  expect(profile.session.clearData).not.toHaveBeenCalled();
});

it('reads once per data directory and protects nested snapshots and defaults', () => {
  const location = jest.spyOn(app, 'getPath').mockReturnValue('/cache-owned');
  const read = jest.spyOn(fs, 'readFileSync').mockReturnValue('{}');
  try {
    const first = getBrowserPreferences();
    for (let index = 0; index < 100; index += 1)
      expect(getBrowserPreferences()).toBe(first);
    expect(read).toHaveBeenCalledTimes(1);
    expect(() => {
      (first as any).permissions = 'block';
    }).toThrow(TypeError);
    expect(() => first.advanced.siteRules.push({} as any)).toThrow(TypeError);
    expect(() => {
      first.cloudSync.categories.preferences = true;
    }).toThrow(TypeError);
    expect(Object.isFrozen(defaultPreferences.advanced)).toBe(false);
    location.mockReturnValue('/cache-another');
    expect(getBrowserPreferences()).not.toBe(first);
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    read.mockRestore();
    location.mockRestore();
  }
});

it('publishes persisted changes before listeners and detaches mutable patches', () => {
  const location = jest.spyOn(app, 'getPath').mockReturnValue('/cache-publish');
  const read = jest.spyOn(fs, 'readFileSync').mockReturnValue('{}');
  const original = getBrowserPreferences();
  const observed: string[] = [];
  const stop = onBrowserPreferencesChanged(() => {
    observed.push(getBrowserPreferences().permissions);
  });
  try {
    const order = ['safe'];
    const updated = updateBrowserPreferences({
      permissions: 'block',
      extensionToolbarOrder: order,
    });
    order.push('later');
    expect(updated).toBe(getBrowserPreferences());
    expect(observed).toEqual(['block']);
    expect(updated.extensionToolbarOrder).toEqual(['safe']);
    expect(original.permissions).toBe('ask');
    expect(read).toHaveBeenCalledTimes(1);
  } finally {
    stop();
    read.mockRestore();
    location.mockRestore();
  }
});

it('keeps the saved snapshot and suppresses notifications after a failed rename', () => {
  const location = jest.spyOn(app, 'getPath').mockReturnValue('/cache-failure');
  const read = jest
    .spyOn(fs, 'readFileSync')
    .mockReturnValue('{"permissions":"block"}');
  const original = getBrowserPreferences();
  const notified = jest.fn();
  const stop = onBrowserPreferencesChanged(notified);
  (fs.renameSync as jest.Mock).mockImplementationOnce(() => {
    throw new Error('disk unavailable');
  });
  try {
    expect(() => updateBrowserPreferences({ permissions: 'ask' })).toThrow(
      'disk unavailable'
    );
    expect(getBrowserPreferences()).toBe(original);
    expect(getBrowserPreferences().permissions).toBe('block');
    expect(notified).not.toHaveBeenCalled();
  } finally {
    stop();
    read.mockRestore();
    location.mockRestore();
  }
});

it('caches missing or malformed defaults and replaces them on a successful save', () => {
  const location = jest.spyOn(app, 'getPath').mockReturnValue('/cache-missing');
  const read = jest.spyOn(fs, 'readFileSync').mockImplementation(() => {
    throw new Error('ENOENT');
  });
  try {
    expect(getBrowserPreferences().permissions).toBe('ask');
    expect(getBrowserPreferences().permissions).toBe('ask');
    expect(read).toHaveBeenCalledTimes(1);
    updateBrowserPreferences({ permissions: 'block' });
    expect(getBrowserPreferences().permissions).toBe('block');
    location.mockReturnValue('/cache-malformed');
    read.mockReturnValue('{bad');
    expect(getBrowserPreferences().permissions).toBe('ask');
    expect(getBrowserPreferences().permissions).toBe('ask');
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    read.mockRestore();
    location.mockRestore();
  }
});

it('keeps unpinned groups off by default and persists the explicit customization', () => {
  expect(defaultPreferences.showUnpinnedGroups).toBe(false);
  expect(validatePreferences({ showUnpinnedGroups: true })).toEqual({
    showUnpinnedGroups: true,
  });
  updateBrowserPreferences({ showUnpinnedGroups: true });
  expect(getBrowserPreferences().showUnpinnedGroups).toBe(true);
  updateBrowserPreferences({ showUnpinnedGroups: false });
  expect(getBrowserPreferences().showUnpinnedGroups).toBe(false);
});

it('defaults updates to automatic and persists explicit opt-outs', () => {
  expect(defaultPreferences.automaticallyDownloadUpdates).toBe(true);
  expect(defaultPreferences.automaticallyInstallUpdates).toBe(true);
  expect(() =>
    validatePreferences({ automaticallyDownloadUpdates: 'yes' } as any)
  ).toThrow('Invalid preference');
  expect(() =>
    validatePreferences({ automaticallyInstallUpdates: 'yes' } as any)
  ).toThrow('Invalid preference');
  updateBrowserPreferences({
    automaticallyDownloadUpdates: false,
    automaticallyInstallUpdates: false,
  });
  expect(getBrowserPreferences()).toEqual(
    expect.objectContaining({
      automaticallyDownloadUpdates: false,
      automaticallyInstallUpdates: false,
    })
  );
  updateBrowserPreferences({
    automaticallyDownloadUpdates: true,
    automaticallyInstallUpdates: true,
  });
});

it('enables panel glass by default and persists it independently of sidebar glass', () => {
  expect(defaultPreferences.translucentAI).toBe(true);
  expect(() => validatePreferences({ translucentAI: 'yes' } as any)).toThrow(
    'Invalid preference'
  );
  const sidebarGlass = getBrowserPreferences().translucentChrome;
  updateBrowserPreferences({ translucentAI: true });
  expect(getBrowserPreferences().translucentAI).toBe(true);
  expect(getBrowserPreferences().translucentChrome).toBe(sidebarGlass);
  updateBrowserPreferences({ translucentAI: false });
  expect(getBrowserPreferences().translucentAI).toBe(false);
});

it('defaults system records to fourteen days and persists every retention option', () => {
  expect(defaultPreferences.systemSpaceRetentionDays).toBe(14);
  for (const days of [14, 30, 90, 0]) {
    updateBrowserPreferences({ systemSpaceRetentionDays: days });
    expect(getBrowserPreferences().systemSpaceRetentionDays).toBe(days);
    expect(
      JSON.parse(
        fs.readFileSync(
          '/preferences-test/browser-preferences.json',
          'utf8'
        ) as string
      ).systemSpaceRetentionDays
    ).toBe(days);
  }
  for (const days of [-1, 1, 7, 7.5, NaN, '7', null]) {
    expect(() =>
      validatePreferences({ systemSpaceRetentionDays: days } as any)
    ).toThrow();
  }
  updateBrowserPreferences({ systemSpaceRetentionDays: 14 });
});

it('upgrades saved seven-day retention without resetting other preferences', () => {
  const location = jest
    .spyOn(app, 'getPath')
    .mockReturnValue('/retention-upgrade');
  const read = jest
    .spyOn(fs, 'readFileSync')
    .mockReturnValue(
      JSON.stringify({ systemSpaceRetentionDays: 7, permissions: 'block' })
    );
  try {
    expect(getBrowserPreferences()).toMatchObject({
      systemSpaceRetentionDays: 14,
      permissions: 'block',
    });
  } finally {
    read.mockRestore();
    location.mockRestore();
  }
});

it('defaults tab overflow to scroll and preserves an explicit dropdown choice', () => {
  expect(defaultPreferences.tabOverflowMode).toBe('scroll');
  expect(() => validatePreferences({ tabOverflowMode: 'invalid' } as any)).toThrow('Invalid preference');
  updateBrowserPreferences({ tabOverflowMode: 'dropdown' });
  expect(getBrowserPreferences().tabOverflowMode).toBe('dropdown');
  updateBrowserPreferences({ tabOverflowMode: 'scroll' });
});

it('turns off old automatic diagnostics defaults and persists new explicit consent', () => {
  const location=jest.spyOn(app,'getPath').mockReturnValue('/diagnostics-consent');
  const read=jest.spyOn(fs,'readFileSync').mockReturnValue(JSON.stringify({shareUsageDiagnostics:true}));
  try {
    expect(getBrowserPreferences().shareUsageDiagnostics).toBe(false);
    expect(updateBrowserPreferences({shareUsageDiagnostics:true})).toMatchObject({shareUsageDiagnostics:true,usageDiagnosticsConsentVersion:1});
    expect(updateBrowserPreferences({shareUsageDiagnostics:false})).toMatchObject({shareUsageDiagnostics:false,usageDiagnosticsConsentVersion:0});
  } finally {read.mockRestore();location.mockRestore();}
});

it('defaults focus suggestions on and persists the independent autofill toggle', () => {
  expect(defaultPreferences.personalDataAutofillOnFocus).toBe(true);
  expect(() => validatePreferences({personalDataAutofillOnFocus:'yes'} as any)).toThrow('Invalid preference');
  updateBrowserPreferences({personalDataAutofillOnFocus:false});
  expect(getBrowserPreferences().personalDataAutofillOnFocus).toBe(false);
  updateBrowserPreferences({personalDataAutofillOnFocus:true});
  expect(getBrowserPreferences().personalDataAutofillOnFocus).toBe(true);
});

it('persists horizontal-only tabs separately from the existing strip with hover previews', () => {
  const control = preferenceControls.find(
    (item) => item.key === 'tabDisplayMode'
  );
  expect(control?.options).toEqual([
    { label: 'Horizontal tab strip', value: 'horizontal-only' },
    { label: 'Horizontal tab strip + popup on hover', value: 'horizontal' },
    { label: 'Popup on hover', value: 'hover' },
    { label: 'Popup on click', value: 'click' },
  ]);
  expect(defaultPreferences.tabDisplayMode).toBe('horizontal');
  for (const mode of [
    'horizontal-only',
    'horizontal',
    'hover',
    'click',
  ] as const) {
    updateBrowserPreferences({ tabDisplayMode: mode });
    expect(getBrowserPreferences().tabDisplayMode).toBe(mode);
    expect(
      JSON.parse(
        fs.readFileSync('/preferences-test/browser-preferences.json', 'utf8') as string
      ).tabDisplayMode
    ).toBe(mode);
  }
  updateBrowserPreferences({ tabDisplayMode: 'horizontal' });
});

it('enables link previews by default and persists the opt-out', () => {
  expect(defaultPreferences.showLinkPreview).toBe(true);
  expect(preferenceControls.find(control => control.key === 'showLinkPreview')).toMatchObject({ section: 'appearance', kind: 'toggle' });
  expect(() => validatePreferences({ showLinkPreview: 'yes' } as any)).toThrow('Invalid preference');
  updateBrowserPreferences({ showLinkPreview: false });
  expect(getBrowserPreferences().showLinkPreview).toBe(false);
  updateBrowserPreferences({ showLinkPreview: true });
});

it('offers low battery alerts by default and persists opting out',()=>{
  expect(defaultPreferences.lowBatteryAlerts).toBe(true);
  expect(preferenceControls.find(control=>control.key==='lowBatteryAlerts')?.section).toBe('performance');
  expect(validatePreferences({lowBatteryAlerts:false})).toEqual({lowBatteryAlerts:false});
  expect(()=>validatePreferences({lowBatteryAlerts:'no'} as any)).toThrow();
  updateBrowserPreferences({lowBatteryAlerts:false});
  expect(getBrowserPreferences().lowBatteryAlerts).toBe(false);
  updateBrowserPreferences({lowBatteryAlerts:true});
});

it('validates start pages and space appearance without allowing privileged navigation', () => {
  expect(validatePreferences({startPage:'custom',startPageURL:'https://example.com',spaceFontSize:18,spaceBackground:false})).toEqual(expect.objectContaining({startPageURL:'https://example.com/',spaceFontSize:18,spaceBackground:false}));
  for (const startPageURL of ['javascript:alert(1)','file:///etc/passwd','https://user:password@example.com']) expect(()=>validatePreferences({startPageURL})).toThrow();
  expect(()=>validatePreferences({spaceFontSize:99})).toThrow();
});


it('validates and persists website popup placements separately from trigger positions', () => {
  const positions = { 'https://example.com': { side: 'above' as const, x: -25, y: 12 } };
  expect(validatePreferences({ personalDataAutofillPopupPositions: positions }).personalDataAutofillPopupPositions).toEqual(positions);
  updateBrowserPreferences({ personalDataAutofillPopupPositions: positions });
  expect(getBrowserPreferences().personalDataAutofillPopupPositions).toEqual(positions);
  for (const value of [
    { 'http://example.com': positions['https://example.com'] },
    { 'https://example.com/path': positions['https://example.com'] },
    { 'https://example.com': { side: 'below', x: 0, y: -12 } },
    { 'https://example.com': { side: 'right', x: 5000, y: 0 } },
  ]) expect(() => validatePreferences({ personalDataAutofillPopupPositions: value } as any)).toThrow('Invalid autofill popup position');
  updateBrowserPreferences({ personalDataAutofillPopupPositions: {} });
});


it('opens Bitwarden through the trusted store request with the requested group scope', async () => {
  const owner = { show: jest.fn(), webContents: { send: jest.fn() } } as any;
  const contents = Object.assign(new EventEmitter(), {
    mainFrame: {}, getURL: () => 'file:///trusted/index.html', isDestroyed: () => false,
  }) as any;
  (BrowserWindow.fromWebContents as jest.Mock).mockReturnValue(owner);
  const profile = { id: 'work', name: 'Work', owner, session: {} };
  (getExtensionProfile as jest.Mock).mockImplementation(id => id === 'work' ? profile : undefined);
  (getExtensionProfiles as jest.Mock).mockReturnValue([profile]);
  try {
    registerPreferences(undefined, sender => sender === contents);
    const handler = (ipcMain.handle as jest.Mock).mock.calls.filter(call => call[0] === 'browser-preference-action').at(-1)![1];
    const event = { sender: contents, senderFrame: contents.mainFrame };
    for (const scope of ['work', 'all']) {
      await handler(event, 'bitwarden', scope);
      expect(owner.webContents.send).toHaveBeenLastCalledWith('browser-tab-request', {
        action: 'store', profileId: scope, url: BITWARDEN_EXTENSION.url,
      });
    }
    expect(owner.show).toHaveBeenCalledTimes(2);
    await expect(handler(event, 'bitwarden', 'missing')).rejects.toThrow('Choose an available browser profile');
    await expect(handler({ ...event, senderFrame: {} }, 'bitwarden', 'all')).rejects.toThrow('Untrusted');
    expect(owner.webContents.send).toHaveBeenCalledTimes(2);
  } finally {
    (getExtensionProfiles as jest.Mock).mockReturnValue([]);
  }
});

it('defaults auto-collapse to one hour and validates independent mode and minute settings', () => {
  expect(defaultPreferences.autoCollapseGroups).toBe('after-inactivity');
  expect(defaultPreferences.autoCollapseGroupsAfterMinutes).toBe(60);
  expect(validatePreferences({ autoCollapseGroups: 'end-of-day', autoCollapseGroupsAfterMinutes: 7 })).toEqual({ autoCollapseGroups: 'end-of-day', autoCollapseGroupsAfterMinutes: 7 });
  expect(validatePreferences({ autoCollapseGroups: 'never' })).toEqual({ autoCollapseGroups: 'never' });
  for (const minutes of [0, -1, 10081, 1.5, NaN]) expect(() => validatePreferences({ autoCollapseGroupsAfterMinutes: minutes })).toThrow();
});

it.each([
  [{translucentAI:false}, true],
  [{translucentAI:false,translucentChrome:false}, false],
  [{translucentAI:false,panelMaterialVersion:1}, false],
])('migrates old panel material once for %j', (saved, expected) => {
  const location = jest.spyOn(app, 'getPath').mockReturnValue('/panel-material-' + JSON.stringify(saved));
  const read = jest.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify(saved));
  try { expect(getBrowserPreferences().translucentAI).toBe(expected); }
  finally { location.mockRestore(); read.mockRestore(); }
});

it('keeps custom AI log periods from before the list existed and accepts Never', () => {
  for (const days of [1, 45, 3650, 0])
    expect(validatePreferences({ auditRetentionDays: days })).toEqual({ auditRetentionDays: days });
  for (const days of [-1, 1.5, 3651, '7'])
    expect(() => validatePreferences({ auditRetentionDays: days } as any)).toThrow();
  expect(defaultPreferences).toMatchObject({ activityRetentionDays: 30, noteRetentionDays: 0, auditRetentionDays: 90 });
  expect(() => validatePreferences({ noteRetentionDays: 1 })).toThrow();
});
