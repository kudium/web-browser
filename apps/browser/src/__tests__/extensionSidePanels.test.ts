import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'events';
import {
  attachExtensionSidePanels,
  extensionPanelURL,
  extensionActiveTab,
  moveExtensionTab,
  openExtensionSidePanel,
} from '../main/extensionSidePanels';
import { extensionPanelDefaults } from '../main/extensionPanelDefaults';

let mockRoot: string;
const mockHosts = new Map<any, any>();
const mockViews: any[] = [];
const mockWindows: any[] = [];
jest.mock('../main/preferences', () => ({ getBrowserPreferences: () => ({}) }));
jest.mock('../main/sidebarPanels', () => ({
  sidebarPanelsFor: (window: any) => mockHosts.get(window),
  sidebarPanelHostFor: (window: any) => mockHosts.get(window),
}));
jest.mock('electron', () => ({
  app: { getPath: () => mockRoot },
  BrowserWindow: jest.fn().mockImplementation((options) => {
    let destroyed = false;
    const window = Object.assign(new (require('events').EventEmitter)(), {
      id: 100 + mockWindows.length,
      options,
      webContents: Object.assign(new (require('events').EventEmitter)(), {
        id: 500 + mockWindows.length,
        session: options.webPreferences.session,
        setWindowOpenHandler: jest.fn(),
        isCurrentlyAudible: () => false,
        isAudioMuted: () => false,
        isLoading: () => false,
        getTitle: () => 'Panel',
        getURL: () => window.loadURL.mock.calls[0]?.[0] || '',
      }),
      loadURL: jest.fn((_url: string) => Promise.resolve()),
      getSize: () => [420, 640],
      setBounds: jest.fn(),
      focus: jest.fn(),
      show: jest.fn(),
      showInactive: jest.fn(),
      isDestroyed: () => destroyed,
      destroy: jest.fn(() => {
        destroyed = true;
        window.webContents.emit('destroyed');
        window.emit('closed');
      }),
    });
    mockWindows.push(window);
    return window;
  }),
  WebContentsView: jest.fn().mockImplementation((options) => {
    const view = {
      webPreferences: options.webPreferences,
      webContents: Object.assign(new (require('events').EventEmitter)(), {
        setWindowOpenHandler: jest.fn(),
        loadURL: jest.fn(() => Promise.resolve()),
      }),
    };
    mockViews.push(view);
    return view;
  }),
}));

function fixture(
  extraHandlers: Array<[string, any]> = [],
  manage?: any,
  bitwarden = false,
  bitwardenVersion = '2026.11.0',
) {
  const extension = {
    id: bitwarden ? 'nngceckbapebfimnlniiiahkandclblb' : 'a'.repeat(32),
    name: 'Panel fixture',
    path: path.join(mockRoot, 'extension'),
    manifest: {
      permissions: ['sidePanel'],
      side_panel: {
        default_path: bitwarden ? 'sidepanel-disabled.html' : 'panel.html',
      },
      ...(bitwarden && {
        version: bitwardenVersion,
        action: { default_popup: 'popup/index.html' },
      }),
    },
  };
  fs.mkdirSync(extension.path);
  for (const file of ['panel.html', 'alternate.html'])
    fs.writeFileSync(path.join(extension.path, file), '<title>Panel</title>');
  if (bitwarden) {
    fs.mkdirSync(path.join(extension.path, 'popup'));
    fs.writeFileSync(
      path.join(extension.path, 'popup/index.html'),
      '<title>Vault</title>',
    );
    fs.writeFileSync(path.join(extension.path, 'sidepanel-disabled.html'), '');
  }
  const window = Object.assign(new EventEmitter(), {
    id: 1,
    isDestroyed: () => false,
    webContents: {},
  });
  const tab1 = { id: 10, session: undefined as any },
    tab2 = { id: 11, session: undefined as any };
  let active = tab1;
  const providers = new Map<string, any>();
  const host = {
    register: (provider: any) => providers.set(provider.info.id, provider),
    remove: (id: string) => providers.delete(id),
    activate: jest.fn(),
    close: jest.fn(),
    state: jest.fn(() => ({ activeId: undefined })),
    activeSession: undefined as any,
  };
  mockHosts.set(window, host);
  let loaded = true;
  const extensions = Object.assign(new EventEmitter(), {
    getAllExtensions: () => (loaded ? [extension] : []),
    getExtension: (id: string) =>
      loaded && id === extension.id ? extension : undefined,
  });
  const store = Object.assign(new EventEmitter(), {
    windows: new Set<any>([window]),
    lastFocusedWindowId: 1,
    tabDetailsCache: new Map(),
    windowDetailsCache: new Map(),
    addWindow: jest.fn(function (this: any, child: any) {
      this.windows.add(child);
      this.emit('window-added', child);
    }),
    getTabById: (id: number) => [tab1, tab2].find((tab) => tab.id === id),
    getWindowById: (id: number) => (id === window.id ? window : undefined),
    getCurrentWindow: () => window,
    getActiveTabFromWindow: () => active,
    tabToWindow: new WeakMap<any, any>([
      [tab1, window],
      [tab2, window],
    ]),
    createTab: jest.fn(() => Promise.resolve(tab1)),
  });
  const originalActivate = jest.fn();
  const handlers = new Map<string, any>([
    ['browserAction.activate', { callback: originalActivate }],
    ...extraHandlers,
  ]);
  const router = {
    handlers,
    sendEvent: jest.fn(),
    apiHandler: () => (name: string, callback: any, options: any) =>
      handlers.set(name, { callback, options }),
  };
  const profileSession = { extensions };
  host.activeSession = profileSession;
  tab1.session = tab2.session = profileSession;
  const api = Object.assign(new EventEmitter(), {
    ctx: { session: profileSession, store, router },
  });
  attachExtensionSidePanels(api as any, 'profile-a', manage);
  const event = { extension, sender: {}, type: 'service-worker' };
  const call = (name: string, options?: any) =>
    handlers.get(`sidePanel.${name}`).callback(event, options);
  const click = () =>
    handlers
      .get('browserAction.activate')
      .callback(
        { type: 'frame', sender: window.webContents },
        { extensionId: extension.id, tabId: 10, eventType: 'click' },
      );
  return {
    extension,
    window,
    store,
    router,
    event,
    call,
    click,
    providers,
    host,
    originalActivate,
    profileSession,
    api,
    reload: () => extensions.emit('extension-loaded', {}, extension),
    unload: () => {
      loaded = false;
      extensions.emit('extension-unloaded', {}, extension);
    },
    setTab: (tabId: number) => {
      active = tabId === 10 ? tab1 : tab2;
      store.emit('active-tab-changed', active, window);
    },
  };
}

beforeEach(() => {
  mockRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'extension-panels-test-'));
  mockHosts.clear();
  mockViews.length = 0;
  mockWindows.length = 0;
});
afterEach(() => fs.rmSync(mockRoot, { recursive: true, force: true }));

test('frame and worker API handlers require sidePanel permission and validate profile targets', () => {
  const f = fixture();
  for (const [name, handler] of f.router.handlers)
    if (name.startsWith('sidePanel.'))
      expect(handler.options.permission).toBe('sidePanel');
  expect(f.call('getOptions')).toEqual({ enabled: true, path: 'panel.html' });
  expect(() => f.call('setOptions', { tabId: 999, enabled: true })).toThrow(
    /Unknown/,
  );
  expect(() => f.call('open', { windowId: 999 })).toThrow(
    /outside this profile/,
  );
  expect(() => f.call('open', { windowId: 1, tabId: 10 })).toThrow(
    /Specify one/,
  );
  expect(() => f.call('open', { windowId: 1 })).toThrow(/user gesture/);
  expect(() => f.call('getOptions', { tabId: '10' })).toThrow(/Invalid/);
  f.extension.manifest.permissions = [];
  expect(() => f.call('setOptions', { enabled: true })).toThrow(
    /missing sidePanel permission/,
  );
});

test('panel paths cannot escape the loaded package through URLs or symlinks', () => {
  const { extension } = fixture();
  fs.writeFileSync(path.join(mockRoot, 'outside.html'), 'private');
  fs.symlinkSync(
    path.join(mockRoot, 'outside.html'),
    path.join(extension.path, 'escape.html'),
  );
  for (const resource of [
    'https://example.com/',
    `chrome-extension://${'b'.repeat(32)}/panel.html`,
    'file:///private',
    'escape.html',
    '%2f..%2foutside.html',
  ])
    expect(() => extensionPanelURL(extension as any, resource)).toThrow();
  expect(extensionPanelURL(extension as any, 'panel.html?mode=sidebar')).toBe(
    `chrome-extension://${extension.id}/panel.html?mode=sidebar`,
  );
});

test('tab-scoped settings follow the active tab and disabling a tab hides its panels', () => {
  const f = fixture();
  f.call('setOptions', { tabId: 11, path: 'alternate.html' });
  let available = [...f.providers.values()].filter((provider) =>
    provider.available(),
  );
  expect(available).toHaveLength(1);
  expect(available[0].contentKey).toContain('/panel.html');
  f.setTab(11);
  available = [...f.providers.values()].filter((provider) =>
    provider.available(),
  );
  expect(available).toHaveLength(1);
  expect(available[0].contentKey).toContain('/alternate.html');
  f.call('setOptions', { tabId: 11, enabled: false });
  expect(
    [...f.providers.values()].filter((provider) => provider.available()),
  ).toHaveLength(0);
  f.setTab(10);
  expect(
    [...f.providers.values()].filter((provider) => provider.available()),
  ).toHaveLength(1);
  f.host.activeSession = {};
  expect(
    [...f.providers.values()].filter((provider) => provider.available()),
  ).toHaveLength(0);
});

test('toolbar action behavior opens the shared host and its view retains profile isolation', () => {
  const f = fixture();
  f.call('setPanelBehavior', { openPanelOnActionClick: true });
  f.click();
  expect(f.host.activate).toHaveBeenCalled();
  expect(f.originalActivate).not.toHaveBeenCalled();
  const provider = [...f.providers.values()].find((item) => item.available());
  const view = provider.createView();
  expect(view.webPreferences).toMatchObject({
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    webSecurity: true,
  });
  expect(view.webPreferences.session).toBe(f.profileSession);
  expect(view.webContents.loadURL).toHaveBeenCalledWith(
    `chrome-extension://${f.extension.id}/panel.html`,
  );
  const popup = view.webContents.setWindowOpenHandler.mock.calls[0][0];
  expect(popup({ url: 'file:///private' })).toEqual({ action: 'deny' });
  expect(f.store.createTab).not.toHaveBeenCalled();
  popup({ url: 'https://example.com/' });
  expect(f.store.createTab).toHaveBeenCalledWith({
    url: 'https://example.com/',
    windowId: 1,
  });
  f.call('open', { windowId: 1 });
  expect(f.host.activate).toHaveBeenCalledTimes(2);
  const contents = view.webContents;
  expect(f.store.tabToWindow.get(contents)).toBe(f.window);
  Object.defineProperty(view, 'webContents', { value: undefined });
  expect(() => contents.emit('destroyed')).not.toThrow();
  expect(f.store.tabToWindow.has(contents)).toBe(false);
});

test('extension reload replaces its document key while ordinary refresh retains it', () => {
  const f = fixture();
  const original = [...f.providers.values()][0];
  f.setTab(11);
  expect([...f.providers.values()][0].contentKey).toBe(original.contentKey);
  f.reload();
  const reloaded = [...f.providers.values()][0];
  expect(reloaded.contentKey).not.toBe(original.contentKey);
  expect(reloaded.info.id).toBe(original.info.id);
});

test('extension unloading destroys its registrations', () => {
  const f = fixture();
  expect(f.providers.size).toBeGreaterThan(0);
  f.unload();
  expect(f.providers.size).toBe(0);
});

test('authentication windows without sidebar hosts do not abort tab creation or refresh', () => {
  const f = fixture();
  const popup = { id: 42, isDestroyed: () => false, webContents: {} };
  f.store.windows.add(popup);
  expect(() => f.store.emit('window-added', popup)).not.toThrow();
  expect(() => f.store.emit('tab-added', { id: 43 })).not.toThrow();
  expect(f.providers.size).toBe(1);
  expect([...f.providers.values()][0].info.id).toContain(':1:');
});

test('tab creation follows the active tab when groups share an extension profile', () => {
  const f = fixture();
  expect(extensionActiveTab(f.api as any, 1)?.id).toBe(10);
  f.setTab(11);
  expect(extensionActiveTab(f.api as any, 1)?.id).toBe(11);
  expect(extensionActiveTab(f.api as any, 999)).toBeUndefined();
});

test('sidebar API requests use the logical owning window instead of an unrelated focused window', () => {
  const create = jest.fn((_event, options) => options);
  const query = jest.fn((_event, _options) => []);
  const f = fixture([
    ['tabs.create', { callback: create }],
    ['tabs.query', { callback: query }],
    ['windows.getCurrent', { callback: () => ({ id: 999 }) }],
    ['windows.get', { callback: (_event: any, id: number) => ({ id }) }],
  ]);
  const view = [...f.providers.values()][0].createView();
  const event = { ...f.event, type: 'frame', sender: view.webContents };
  expect(
    f.router.handlers
      .get('tabs.create')
      .callback(event, { url: 'https://example.com/' }),
  ).toMatchObject({ windowId: 1 });
  expect(
    f.router.handlers
      .get('tabs.query')
      .callback(event, { currentWindow: true, active: true }),
  ).toEqual([]);
  expect(query).toHaveBeenLastCalledWith(event, {
    currentWindow: false,
    active: true,
    windowId: 1,
  });
  expect(f.router.handlers.get('windows.getCurrent').callback(event)).toEqual({
    id: 1,
  });
  expect(f.router.handlers.get('windows.getCurrent').callback(f.event)).toEqual(
    { id: 999 },
  );
});

test('management uses the existing extension control with its logical owner and current tab', () => {
  const manage = jest.fn(),
    f = fixture([], manage);
  [...f.providers.values()][0].manage();
  expect(manage).toHaveBeenCalledWith(
    f.window,
    expect.objectContaining({ id: 10 }),
    f.extension.id,
  );
  f.setTab(11);
  [...f.providers.values()][0].manage();
  expect(manage).toHaveBeenLastCalledWith(
    f.window,
    expect.objectContaining({ id: 11 }),
    f.extension.id,
  );
});

test('an extension close request affects only its own open panel when other native panels are open', () => {
  const f = fixture();
  const own = [...f.providers.keys()][0];
  (f.host.state as jest.Mock).mockReturnValue({
    activeId: 'foreign-extension',
    openedPanels: [
      { id: own },
      { id: 'foreign-extension' },
      { id: 'hook-output' },
    ],
  });
  f.call('close', { windowId: 1 });
  expect(f.host.close).toHaveBeenCalledTimes(1);
  expect(f.host.close).toHaveBeenCalledWith(own);
});

test('extension popup windows retain profile and workspace tab context while reporting their own close identity', async () => {
  const query = jest.fn((_event, _options) => []);
  const f = fixture([
    ['tabs.query', { callback: query }],
    ['windows.getCurrent', { callback: () => ({ id: 999 }) }],
    ['windows.get', { callback: (_event: any, id: number) => ({ id }) }],
  ]);
  const create = f.router.handlers.get('windows.create').callback;
  const details = await create(f.event, {
    type: 'popup',
    url: `chrome-extension://${f.extension.id}/panel.html?request=dummy`,
    width: 420,
    height: 640,
  });
  const popup = mockWindows[0];
  expect(details).toEqual({ id: popup.id, type: 'popup' });
  expect(popup.options).toMatchObject({
    parent: f.window,
    webPreferences: {
      session: f.profileSession,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  expect(f.store.tabToWindow.get(popup.webContents)).toBe(f.window);
  const event = { ...f.event, type: 'frame', sender: popup.webContents };
  expect(f.router.handlers.get('windows.getCurrent').callback(event)).toEqual({
    id: popup.id,
  });
  expect(
    f.router.handlers
      .get('tabs.query')
      .callback(event, { active: true, currentWindow: true }),
  ).toEqual([]);
  expect(query).toHaveBeenLastCalledWith(event, {
    active: true,
    windowId: f.window.id,
    currentWindow: false,
  });
  const preventDefault = jest.fn();
  popup.webContents.emit(
    'will-redirect',
    { preventDefault },
    'https://example.com/',
  );
  expect(preventDefault).toHaveBeenCalled();
  popup.webContents.emit(
    'will-navigate',
    { preventDefault },
    'https://example.com/',
  );
  expect(f.store.createTab).toHaveBeenCalledWith({
    url: 'https://example.com/',
    windowId: f.window.id,
  });
  f.store.lastFocusedWindowId = popup.id;
  popup.destroy();
  expect(f.store.tabToWindow.has(popup.webContents)).toBe(false);
  expect(f.store.lastFocusedWindowId).toBe(f.window.id);
  expect(f.window.listenerCount('closed')).toBe(0);
  expect(f.window.isDestroyed()).toBe(false);
});

test('an extension finds, focuses and closes only its own popup windows', async () => {
  const workspaceTab = { id: 10, windowId: 1 };
  const getTab = jest.fn(() => ({ id: -1 }));
  const removeTabs = jest.fn();
  const update = jest.fn();
  const f = fixture([
    ['tabs.query', { callback: () => [workspaceTab] }],
    ['tabs.get', { callback: getTab }],
    ['tabs.remove', { callback: removeTabs }],
    ['windows.update', { callback: update }],
    ['windows.get', { callback: (_event: any, id: number) => ({ id }) }],
  ]);
  const call = (name: string, event: any, ...args: any[]) =>
    f.router.handlers.get(name).callback(event, ...args);
  const page = `chrome-extension://${f.extension.id}/panel.html`;
  await call('windows.create', f.event, {
    type: 'popup',
    url: `${page}?singleActionPopout=save`,
  });
  const popup = mockWindows[0];
  const own = { id: popup.webContents.id, windowId: popup.id };
  const other = { ...f.event, extension: { id: 'b'.repeat(32) } };

  expect(call('tabs.query', f.event, { url: `${page}*` })).toContainEqual(
    expect.objectContaining(own),
  );
  expect(call('tabs.query', f.event, { windowType: 'popup' })).toEqual([
    expect.objectContaining(own),
  ]);
  expect(call('tabs.query', f.event, { windowType: 'normal' })).toEqual([
    workspaceTab,
  ]);
  // Only * is a wildcard, so a dot cannot match another character.
  for (const options of [
    { url: page },
    { url: `${page.replace('.html', 'xhtml')}*` },
    { windowId: 1 },
    { currentWindow: true },
  ])
    expect(call('tabs.query', f.event, options)).toEqual([workspaceTab]);
  expect(call('tabs.query', other, {})).toEqual([workspaceTab]);
  expect(call('tabs.get', f.event, own.id)).toMatchObject(own);
  expect(call('tabs.get', other, own.id)).toEqual({ id: -1 });

  call('windows.update', f.event, popup.id, { focused: true, width: 500 });
  expect(popup.focus).toHaveBeenCalledTimes(1);
  expect(popup.setBounds).toHaveBeenCalledWith({ width: 500 });
  call('windows.update', other, popup.id, { focused: true });
  expect(popup.focus).toHaveBeenCalledTimes(1);
  expect(() =>
    call('windows.update', f.event, popup.id, { width: 1 }),
  ).toThrow('bounds');

  call('tabs.remove', other, own.id);
  expect(popup.isDestroyed()).toBe(false);
  call('tabs.remove', f.event, [own.id, 10]);
  expect(popup.isDestroyed()).toBe(true);
  expect(removeTabs).toHaveBeenLastCalledWith(f.event, [10]);
  expect(f.router.sendEvent).toHaveBeenCalledWith(
    f.extension.id,
    'tabs.onRemoved',
    own.id,
    { windowId: own.windowId, isWindowClosing: true },
  );
  expect(call('tabs.query', f.event, { windowType: 'popup' })).toEqual([]);
});

test('popup requests reject privileged destinations, foreign profiles and invalid options before creating a window', async () => {
  const f = fixture([
    ['windows.get', { callback: (_event: any, id: number) => ({ id }) }],
  ]);
  const create = f.router.handlers.get('windows.create').callback;
  for (const options of [
    { type: 'popup', url: 'https://example.com/' },
    { type: 'popup', url: 'chrome-extension://foreign/panel.html' },
    { type: 'popup', url: 'file:///etc/passwd' },
    { type: 'popup', url: 'missing.html' },
    { type: 'popup', url: 'panel.html', incognito: true },
    { type: 'popup', url: 'panel.html', width: NaN },
    { type: 'popup', url: 'panel.html', left: Infinity },
    { type: 'popup', url: 'panel.html', focused: 'yes' },
    { type: 'normal', url: 'panel.html' },
    { type: 'popup', url: ['panel.html', 'alternate.html'] },
  ])
    await expect(create(f.event, options)).rejects.toThrow();
  const tab = f.store.getTabById(10)!;
  tab.session = {};
  await expect(
    create(f.event, { type: 'popup', url: 'panel.html' }),
  ).rejects.toThrow('profile');
  expect(mockWindows).toHaveLength(0);
});

test('unloading an extension or closing its owner releases its popup without closing unrelated windows', async () => {
  const f = fixture([
    ['windows.get', { callback: (_event: any, id: number) => ({ id }) }],
  ]);
  const create = f.router.handlers.get('windows.create').callback;
  await create(f.event, { type: 'popup', url: 'panel.html', focused: false });
  const first = mockWindows[0];
  expect(first.showInactive).toHaveBeenCalled();
  f.window.emit('closed');
  expect(first.isDestroyed()).toBe(true);
  await create(f.event, { type: 'popup', url: 'panel.html' });
  f.unload();
  expect(mockWindows[1].isDestroyed()).toBe(true);
  await expect(
    create(f.event, { type: 'popup', url: 'panel.html' }),
  ).rejects.toThrow('unavailable');
  expect(f.window.isDestroyed()).toBe(false);
});

test.each(['2026.11.0', '2026.11.1', '2027.1.0'])(
  'Bitwarden %s opens a retained vault panel even when its vendor side panel is disabled',
  (version) => {
    const f = fixture([], undefined, true, version);
    expect(f.call('getOptions').path).toBe('sidepanel-disabled.html');
    f.call('setOptions', { enabled: false });
    const vault = [...f.providers.values()].find((provider) =>
      provider.info.id.endsWith(':vault'),
    );
    expect(vault.contentKey).toContain('popup/index.html?uilocation=sidebar');
    expect(vault.available()).toBe(true);
    expect(f.call('getPanelBehavior')).toEqual({
      openPanelOnActionClick: true,
    });
    f.click();
    expect(f.host.activate).toHaveBeenCalledWith(vault.info.id);
    expect(f.originalActivate).not.toHaveBeenCalled();
    openExtensionSidePanel(f.api as any, f.window as any, f.extension.id);
    f.host.activeSession = {};
    expect(() =>
      openExtensionSidePanel(f.api as any, f.window as any, f.extension.id),
    ).toThrow('unavailable');
  },
);

test('panel defaults preserve incompatible layouts, other extension identities and explicit popup behavior', () => {
  const f = fixture([], undefined, true);
  expect(
    extensionPanelDefaults({
      ...f.extension,
      manifest: {
        ...f.extension.manifest,
        action: { default_popup: 'new-popup.html' },
      },
    } as any).openOnAction,
  ).toBe(false);
  expect(
    extensionPanelDefaults({ ...f.extension, id: 'another-extension' } as any)
      .openOnAction,
  ).toBe(false);
  expect(
    extensionPanelDefaults({
      ...f.extension,
      manifest: { ...f.extension.manifest, permissions: [] },
    } as any).openOnAction,
  ).toBe(false);
  f.call('setPanelBehavior', { openPanelOnActionClick: false });
  f.click();
  expect(f.originalActivate).toHaveBeenCalled();
});

test('Bitwarden migrates an incidental saved popup default and preserves explicit choices', () => {
  const key = 'profile-a:nngceckbapebfimnlniiiahkandclblb';
  fs.writeFileSync(
    path.join(mockRoot, 'extension-side-panels.json'),
    JSON.stringify({
      [key]: { options: { enabled: false }, openPanelOnActionClick: false },
    }),
  );
  const f = fixture([], undefined, true);
  expect(f.call('getPanelBehavior')).toEqual({ openPanelOnActionClick: true });
  f.click();
  expect(f.originalActivate).not.toHaveBeenCalled();
  f.call('setPanelBehavior', { openPanelOnActionClick: false });
  const saved = JSON.parse(
    fs.readFileSync(path.join(mockRoot, 'extension-side-panels.json'), 'utf8'),
  )[key];
  expect(saved.actionBehaviorExplicit).toBe(true);
  expect(saved.openPanelOnActionClick).toBe(false);
});

test('runtime contexts identify retained panels, keep document identity stable, and remove closed documents', () => {
  const f = fixture();
  f.reload();
  const provider = [...f.providers.values()][0];
  const view = provider.createView();
  const url = `chrome-extension://${f.extension.id}/panel.html`;
  view.webContents.getURL = () => url;
  view.webContents.isDestroyed = () => false;
  const query = (filter: any = {}) => f.router.handlers.get('runtime.getContexts').callback(f.event, filter);
  const [context] = query({ contextTypes: ['SIDE_PANEL'] });
  expect(context).toMatchObject({ contextType: 'SIDE_PANEL', windowId: f.window.id, tabId: -1, documentUrl: url });
  expect(query()[0].contextId).toBe(context.contextId);
  expect(query({ contextTypes: ['POPUP'] })).toEqual([]);
  expect(query({ documentUrls: [url] })).toHaveLength(1);
  expect(() => query({ documentUrls: 'invalid' })).toThrow('filter');
  view.webContents.emit('did-start-navigation', { isSameDocument: true });
  expect(query()[0].contextId).toBe(context.contextId);
  view.webContents.emit('did-start-navigation', { isSameDocument: false });
  expect(query()[0].contextId).not.toBe(context.contextId);
  view.webContents.emit('destroyed');
  expect(query()).toEqual([]);
});

test('moving a live extension tab preserves an active tab in each window', async () => {
  const { api, store, window } = fixture();
  const second = Object.assign(new EventEmitter(), { id: 2, isFocused: () => true, isDestroyed: () => false });
  const first = store.getTabById(10)!;
  const moved = store.getTabById(11)!;
  const active = new WeakMap<object, typeof first>([[window, moved]]);
  Object.assign(store, {
    tabs: new Set([first, moved]),
    windowToActiveTab: active,
    getActiveTabFromWindow: (owner: object) => active.get(owner),
  });
  store.tabDetailsCache.set(first.id, { windowId: 1, active: false });
  store.tabDetailsCache.set(moved.id, { windowId: 1, active: true });
  moveExtensionTab(api as any, moved as any, second as any);
  expect(active.has(window)).toBe(false);
  expect(store.tabDetailsCache.get(moved.id)).toEqual({ windowId: 2, active: false });
  active.set(window, first);
  active.set(second, moved);
  store.emit('active-tab-changed', moved, second);
  store.tabDetailsCache.get(moved.id).active = true;
  await Promise.resolve();
  expect(store.tabDetailsCache.get(first.id).active).toBe(true);
  expect(store.tabDetailsCache.get(moved.id).active).toBe(true);
});

test('worker window queries use a single focused window and never widen a missing or conflicting scope', () => {
  const query = jest.fn((_event, opts) => [{windowId: opts.windowId}]);
  const f = fixture([['tabs.query', {callback: query}]]);
  const run = f.router.handlers.get('tabs.query').callback;
  const worker = {...f.event, type: 'service-worker', sender: {}};
  expect(run(worker,{currentWindow:true})).toEqual([{windowId:1}]);
  expect(run(worker,{lastFocusedWindow:true})).toEqual([{windowId:1}]);
  expect(run(worker,{windowId:2,currentWindow:true})).toEqual([]);
  const view = [...f.providers.values()][0].createView();
  const panel = {...worker,type:'frame',sender:view.webContents};
  const second = {...f.window,id:2};
  const current = jest.spyOn(f.store,'getCurrentWindow');
  current.mockReturnValue(second as any);
  expect(run(panel,{windowId:-2})).toEqual([{windowId:1}]);
  expect(run(panel,{currentWindow:true,lastFocusedWindow:true})).toEqual([]);
  expect(run(panel,{lastFocusedWindow:true})).toEqual([{windowId:2}]);
  current.mockReturnValue(undefined as any);
  expect(run(worker,{currentWindow:true})).toEqual([]);
});
