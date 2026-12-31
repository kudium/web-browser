import {
  app,
  BrowserWindow,
  Session,
  WebContents,
  WebContentsView,
} from 'electron';
import type { Extension, WebFrameMain } from 'electron';
import type { ElectronChromeExtensions } from 'electron-chrome-extensions';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { attachPanelContextMenu } from './shellContextMenu';
import { sidebarPanelsFor, sidebarPanelHostFor } from './sidebarPanels';
import { extensionDocumentId } from './extensionDocumentId';
import { extensionPanelDefaults } from './extensionPanelDefaults';

// The installed adapter supplies the explicit activation flag in
// .erb/scripts/patch-extension-events.cjs.
declare module 'electron-chrome-extensions' {
  interface ElectronChromeExtensions {
    addTab(tab: WebContents, window: BrowserWindow, active: boolean): void;
  }
}

const panelOpeners = new WeakMap<
  ElectronChromeExtensions,
  (extensionId: string, window: BrowserWindow) => void
>();

/** Browser-owned actions use the same registered panel and profile validation. */
export function openExtensionSidePanel(
  api: ElectronChromeExtensions,
  window: BrowserWindow,
  extensionId: string,
) {
  const open = panelOpeners.get(api);
  if (!open) throw new Error('Extension panel is unavailable');
  open(extensionId, window);
}

interface PanelOptions {
  enabled?: boolean;
  path?: string;
  tabId?: number;
}
interface ExtensionEvent {
  extension?: Extension;
  sender: WebContents;
  senderFrame?: WebFrameMain;
  type: string;
}
interface Context {
  session: Session;
  router: {
    apiHandler(): (
      name: string,
      callback: (event: ExtensionEvent, options?: any) => any,
      options?: { permission?: string },
    ) => void;
    sendEvent(extensionId: string, name: string, ...details: unknown[]): void;
    handlers: Map<
      string,
      { callback: (event: ExtensionEvent, ...details: any[]) => any }
    >;
  };
  store: {
    tabs?: Set<WebContents>;
    windows: Set<BrowserWindow>;
    lastFocusedWindowId?: number;
    addWindow(window: BrowserWindow): void;
    windowDetailsCache: Map<number, any>;
    getTabById(id: number): WebContents | undefined;
    getWindowById(id: number): BrowserWindow | undefined;
    getCurrentWindow(): BrowserWindow | undefined;
    createTab(options: { url: string; windowId: number }): Promise<WebContents>;
    getActiveTabFromWindow(window: BrowserWindow): WebContents | undefined;
    tabToWindow: WeakMap<WebContents, BrowserWindow>;
    windowToActiveTab: WeakMap<BrowserWindow, WebContents>;
    tabDetailsCache: Map<number, { windowId?: number; active?: boolean }>;
    on(name: string, callback: (...args: any[]) => void): void;
  };
}

/** addTab ignores existing tabs and removeTab would close the live page. */
export function moveExtensionTab(
  api: ElectronChromeExtensions,
  contents: WebContents,
  owner: BrowserWindow,
) {
  const { store } = (api as unknown as { ctx: Context }).ctx;
  const previous = store.tabToWindow.get(contents);
  if (!previous || previous === owner || !store.tabs?.has(contents)) return;
  if (store.windowToActiveTab.get(previous) === contents)
    store.windowToActiveTab.delete(previous);
  store.tabToWindow.set(contents, owner);
  const details = store.tabDetailsCache.get(contents.id);
  if (details) {
    details.windowId = owner.id;
    details.active = false;
  }
  store.windowDetailsCache.delete(previous.id);
  store.windowDetailsCache.delete(owner.id);
  if (owner.isFocused()) store.lastFocusedWindowId = owner.id;
  store.addWindow(owner);
}

/** Resolve the active browser tab in the request's profile/window, not a stale callback tab. */
export function extensionActiveTab(
  api: ElectronChromeExtensions | undefined,
  windowId?: number,
) {
  const ctx = (api as unknown as { ctx: Context } | undefined)?.ctx;
  if (!ctx) return undefined;
  const owner =
    windowId === undefined || windowId === -2
      ? ctx.store.getCurrentWindow()
      : ctx.store.getWindowById(windowId);
  return owner ? ctx.store.getActiveTabFromWindow(owner) : undefined;
}

/** Keep relative panel resources inside the reviewed, loaded extension package. */
export function extensionPanelURL(
  extension: Pick<Extension, 'id' | 'path'>,
  resource: string,
) {
  if (
    typeof resource !== 'string' ||
    !resource ||
    resource.length > 4096 ||
    resource.includes('\\')
  )
    throw new Error('Invalid side panel path');
  const url = new URL(resource, `chrome-extension://${extension.id}/`);
  if (
    url.protocol !== 'chrome-extension:' ||
    url.hostname !== extension.id ||
    url.username ||
    url.password
  )
    throw new Error('Side panel must belong to its extension');
  const root = fs.realpathSync(extension.path);
  const filename = fs.realpathSync(
    path.join(root, decodeURIComponent(url.pathname)),
  );
  if (!filename.startsWith(root + path.sep) || !fs.statSync(filename).isFile())
    throw new Error('Side panel resource is outside the extension package');
  return url.href;
}

function object(value: unknown): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid side panel options');
}
function id(value: unknown) {
  if (!Number.isSafeInteger(value) || (value as number) < 0)
    throw new Error('Invalid side panel tab or window');
  return value as number;
}

/** The compatibility router already authenticates frame/worker provenance and permissions. */
export function attachExtensionSidePanels(
  api: ElectronChromeExtensions,
  profileId: string,
  manage?: (
    owner: BrowserWindow,
    contents: WebContents | undefined,
    extensionId: string,
  ) => void,
) {
  const ctx = (api as unknown as { ctx: Context }).ctx;
  if (!ctx?.router?.apiHandler || !ctx.store)
    throw new Error('Extension side panel adapter needs dependency review');
  const handle = ctx.router.apiHandler();
  // Extension pages are not browser tabs, but still have a logical owning
  // window. Preserve that context across pop-out and authentication windows.
  const createTabHandler = ctx.router.handlers.get('tabs.create');
  if (createTabHandler) {
    const original = createTabHandler.callback;
    createTabHandler.callback = (event, options = {}) => {
      object(options);
      const owner = ctx.store.tabToWindow.get(event.sender);
      return original(
        event,
        owner &&
          !owner.isDestroyed() &&
          (options.windowId === undefined || options.windowId === -2)
          ? { ...options, windowId: owner.id }
          : options,
      );
    };
  }
  const popupWindows = new WeakMap<WebContents, BrowserWindow>();
  const popups = new Map<BrowserWindow, string>();
  /**
   * The tabs inside an extension's own popup windows. Extensions find their
   * finished popups here to close them. `windowId` must be the popup's: the tab
   * store maps these pages to the browser window that opened them.
   */
  const popupTabs = (
    extensionId: string | undefined,
    options: Record<string, unknown> = {},
  ) => {
    // "Current window" means the browser window that opened the popup.
    if (options.currentWindow === true || options.lastFocusedWindow === true)
      return [];
    const matches = (value: unknown, text: string) =>
      value === undefined ||
      (Array.isArray(value) ? value : [value]).some(
        (pattern) =>
          typeof pattern === 'string' &&
          new RegExp(
            `^${pattern
              .split('*')
              .map((part) => part.replace(/[\\^$+?.()|[\]{}]/g, '\\$&'))
              .join('.*')}$`,
          ).test(text),
      );
    return [...popups]
      .filter(([popup, id]) => id === extensionId && !popup.isDestroyed())
      .map(([popup]) => {
        const contents = popup.webContents;
        const [width, height] = popup.getSize();
        return {
          id: contents.id,
          windowId: popup.id,
          windowType: 'popup',
          index: 0,
          groupId: -1,
          active: true,
          highlighted: true,
          selected: true,
          pinned: false,
          discarded: false,
          frozen: false,
          autoDiscardable: true,
          incognito: false,
          audible: contents.isCurrentlyAudible(),
          muted: contents.isAudioMuted(),
          status: contents.isLoading() ? 'loading' : 'complete',
          title: contents.getTitle(),
          url: contents.getURL(),
          width,
          height,
        };
      })
      .filter(
        (tab) =>
          matches(options.url, tab.url) &&
          matches(options.title, tab.title) &&
          Object.entries(options).every(
            ([key, value]) =>
              value === undefined ||
              ['url', 'title', 'currentWindow', 'lastFocusedWindow'].includes(
                key,
              ) ||
              (tab as Record<string, unknown>)[key] === value,
          ),
      )
      .map(({ windowType, muted, ...tab }) => ({
        ...tab,
        mutedInfo: { muted },
      }));
  };
  const pageContexts = new Map<WebContents, { contextId: string; type: 'POPUP' | 'SIDE_PANEL'; owner: BrowserWindow; extensionId: string }>();
  const contextIds = new WeakMap<WebContents, string>();
  const workerContextIds = new Map<number, string>();
  const recordContext = (contents: WebContents, extensionId: string, owner: BrowserWindow, type: 'POPUP' | 'SIDE_PANEL') => {
    pageContexts.set(contents, { contextId: randomUUID(), extensionId, owner, type });
    contents.once('destroyed', () => pageContexts.delete(contents));
    contents.on('did-start-navigation', (event) => {
      if (event.isSameDocument || event.isMainFrame === false) return;
      const context = pageContexts.get(contents);
      if (context) context.contextId = randomUUID();
    });
  };
  handle('runtime.getContexts', (event, filter = {}) => {
    object(filter);
    const extension = event.extension && ctx.session.extensions.getExtension(event.extension.id);
    if (!extension) throw new Error('Extension is unavailable');
    const keys = new Set(['contextTypes', 'contextIds', 'documentIds', 'documentUrls', 'documentOrigins', 'tabIds', 'windowIds', 'frameIds', 'incognito']);
    if (Object.keys(filter).some(key => !keys.has(key))) throw new Error('Invalid extension context filter');
    for (const [key, value] of Object.entries(filter)) {
      if (key === 'incognito' ? typeof value !== 'boolean' : !Array.isArray(value) || value.length > 100 || value.some(v => ['tabIds', 'windowIds', 'frameIds'].includes(key) ? !Number.isSafeInteger(v) : typeof v !== 'string'))
        throw new Error('Invalid extension context filter');
    }
    const contexts: Array<Record<string, any>> = [];
    const addPage = (contents: WebContents, contextId: string, contextType: string, owner?: BrowserWindow) => {
      if (contents.isDestroyed()) return;
      const url = contents.getURL();
      if (!url.startsWith(`chrome-extension://${extension.id}/`)) return;
      contexts.push({ contextId, contextType, tabId: ctx.store.tabs?.has(contents) ? contents.id : -1,
        windowId: owner?.id ?? -1, frameId: 0, incognito: false, documentUrl: url,
        documentOrigin: `chrome-extension://${extension.id}` });
    };
    for (const [contents, context] of pageContexts) {
      if (context.extensionId === extension.id) addPage(contents, context.contextId, context.type, popupWindows.get(contents) || context.owner);
    }
    for (const contents of ctx.store.tabs || []) {
      if (!contextIds.has(contents)) {
        contextIds.set(contents, randomUUID());
        contents.on('did-start-navigation', event => { if (!event.isSameDocument && event.isMainFrame !== false) contextIds.set(contents, randomUUID()); });
      }
      addPage(contents, contextIds.get(contents)!, 'TAB', ctx.store.tabToWindow.get(contents));
    }
    for (const [version, worker] of Object.entries(ctx.session.serviceWorkers?.getAllRunning() || {})) {
      if (!worker.scriptUrl.startsWith(`chrome-extension://${extension.id}/`)) continue;
      const versionId = Number(version);
      if (!workerContextIds.has(versionId)) workerContextIds.set(versionId, randomUUID());
      contexts.push({ contextId: workerContextIds.get(versionId), contextType: 'BACKGROUND', tabId: -1, windowId: -1, frameId: -1, incognito: false });
    }
    const fields: Record<string, string> = { contextTypes: 'contextType', contextIds: 'contextId', documentIds: 'documentId', documentUrls: 'documentUrl', documentOrigins: 'documentOrigin', tabIds: 'tabId', windowIds: 'windowId', frameIds: 'frameId' };
    return contexts.filter(context => Object.entries(filter).every(([key, value]) => key === 'incognito' ? context.incognito === value : (value as unknown[]).includes(context[fields[key]])));
  });
  const currentWindowHandler = ctx.router.handlers.get('windows.getCurrent');
  const queryTabsHandler = ctx.router.handlers.get('tabs.query');
  if (queryTabsHandler) {
    const original = queryTabsHandler.callback;
    queryTabsHandler.callback = (event, options = {}) => {
      object(options);
      // Workers have no owning tab. Resolve their current window just as
      // windows.getCurrent does, without widening a missing target to all tabs.
      const owner = ctx.store.tabToWindow.get(event.sender);
      const focused = ctx.store.getCurrentWindow();
      const last = focused && popups.has(focused)
        ? ctx.store.tabToWindow.get(focused.webContents)
        : focused;
      const current = owner && !owner.isDestroyed() ? owner : last;
      const currentId = current?.id;
      const lastId = last?.id;
      let windowId = options.windowId;
      if (windowId === -2 || options.currentWindow === true) {
        if (currentId === undefined ||
            (windowId !== undefined && windowId !== -2 && windowId !== currentId)) return [];
        windowId = currentId;
      }
      if (options.lastFocusedWindow === true) {
        if (lastId === undefined || (windowId !== undefined && windowId !== lastId)) return [];
        windowId = lastId;
      }
      const query = windowId === undefined ? options : {
        ...options, windowId,
        ...(options.currentWindow === true && { currentWindow: false }),
      };
      const tabs = options.windowType !== undefined && options.windowType !== 'normal'
        ? [] : original(event, query);
      const results = [...tabs, ...popupTabs(event.extension?.id, options)];
      return results.filter(tab =>
        (options.currentWindow !== false || tab.windowId !== currentId) &&
        (options.lastFocusedWindow !== false || tab.windowId !== lastId));
    };
  }
  // Popup tabs stay outside the workspace tab store, so answer for them here.
  const getTabHandler = ctx.router.handlers.get('tabs.get');
  if (getTabHandler) {
    const original = getTabHandler.callback;
    getTabHandler.callback = (event, id) =>
      popupTabs(event.extension?.id).find((tab) => tab.id === id) ||
      original(event, id);
  }
  const removeTabsHandler = ctx.router.handlers.get('tabs.remove');
  if (removeTabsHandler) {
    const original = removeTabsHandler.callback;
    removeTabsHandler.callback = (event, value) => {
      const ids = Array.isArray(value) ? value : [value];
      const own = popupTabs(event.extension?.id).filter((tab) =>
        ids.includes(tab.id),
      );
      const rest = ids.filter((id) => !own.some((tab) => tab.id === id));
      for (const tab of own)
        for (const popup of popups.keys())
          if (popup.id === tab.windowId && !popup.isDestroyed())
            popup.destroy();
      return rest.length ? original(event, rest) : undefined;
    };
  }
  // Extensions bring back a popup that is already open instead of making another.
  const updateWindowHandler = ctx.router.handlers.get('windows.update');
  if (updateWindowHandler) {
    const original = updateWindowHandler.callback;
    updateWindowHandler.callback = (event, id, changes = {}) => {
      object(changes);
      const popup = [...popups].find(
        ([window, extensionId]) =>
          window.id === id &&
          extensionId === event.extension?.id &&
          !window.isDestroyed(),
      )?.[0];
      if (popup) {
        const bounds: Partial<Electron.Rectangle> = {};
        for (const [key, side, minimum, maximum] of [
          ['left', 'x', -100000, 100000],
          ['top', 'y', -100000, 100000],
          ['width', 'width', 100, 2000],
          ['height', 'height', 100, 2000],
        ] as const) {
          const value = changes[key];
          if (value === undefined) continue;
          if (
            !Number.isSafeInteger(value) ||
            (value as number) < minimum ||
            (value as number) > maximum
          )
            throw new Error('Invalid popup bounds');
          bounds[side] = value as number;
        }
        if (Object.keys(bounds).length) popup.setBounds(bounds);
        if (changes.focused === true) popup.focus();
      }
      return original(event, id, changes);
    };
  }
  const getWindowHandler = ctx.router.handlers.get('windows.get');
  if (currentWindowHandler && getWindowHandler) {
    const original = currentWindowHandler.callback;
    currentWindowHandler.callback = (event, options) => {
      const popup = popupWindows.get(event.sender);
      if (popup && !popup.isDestroyed())
        return getWindowHandler.callback(event, popup.id);
      const owner = ctx.store.tabToWindow.get(event.sender);
      return owner && !owner.isDestroyed()
        ? getWindowHandler.callback(event, owner.id)
        : original(event, options);
    };
  }
  const globalOptions = new Map<string, PanelOptions>();
  // Reloading an extension invalidates its retained documents even at the same URL.
  const extensionGenerations = new Map<string, number>();
  const tabOptions = new Map<string, Map<number, PanelOptions>>();
  const behaviors = new Map<string, boolean>();
  const gestures = new Map<string, number>();
  const registered = new Map<
    string,
    { window: BrowserWindow; panelId: string; extensionId: string }
  >();
  const settingsFile = path.join(
    app.getPath('userData'),
    'extension-side-panels.json',
  );
  type Settings = Record<
    string,
    {
      options?: PanelOptions;
      openPanelOnActionClick?: boolean;
      actionBehaviorExplicit?: boolean;
    }
  >;
  const readSettings = (): Settings => {
    try {
      if (fs.statSync(settingsFile).size > 2 * 1024 * 1024) return {};
      const value = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
      return value && typeof value === 'object' && !Array.isArray(value)
        ? value
        : {};
    } catch {
      return {};
    }
  };
  let settings = readSettings();
  const actionOpensPanel = (extensionId: string) => {
    const extension = ctx.session.extensions.getExtension(extensionId);
    return (
      behaviors.get(extensionId) ??
      (extension ? extensionPanelDefaults(extension).openOnAction : false)
    );
  };
  const save = (extensionId: string) => {
    // Read current records so other profiles' writes are preserved.
    settings = readSettings();
    settings[`${profileId}:${extensionId}`] = {
      options: globalOptions.get(extensionId),
      ...(behaviors.has(extensionId) && {
        openPanelOnActionClick: behaviors.get(extensionId),
        actionBehaviorExplicit: true,
      }),
    };
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fs.writeFileSync(settingsFile + '.tmp', JSON.stringify(settings), {
      mode: 0o600,
    });
    fs.renameSync(settingsFile + '.tmp', settingsFile);
  };
  const loaded = () =>
    ctx.session.extensions
      .getAllExtensions()
      .filter((extension) =>
        extension.manifest.permissions?.includes('sidePanel'),
      );
  const getOptions = (extension: Extension, tabId?: number): PanelOptions => {
    const defaults = extension.manifest.side_panel?.default_path;
    return {
      enabled: true,
      ...(typeof defaults === 'string' && { path: defaults }),
      ...globalOptions.get(extension.id),
      ...(tabId !== undefined && tabOptions.get(extension.id)?.get(tabId)),
      ...(tabId !== undefined && { tabId }),
    };
  };
  const currentOptions = (extension: Extension, window: BrowserWindow) => {
    const tab = ctx.store.getActiveTabFromWindow(window);
    const override = tab && tabOptions.get(extension.id)?.get(tab.id);
    const options = getOptions(extension, tab?.id);
    const vault = extensionPanelDefaults(extension);
    if (
      vault.openOnAction &&
      (options.enabled === false ||
        options.path === extension.manifest.side_panel?.default_path)
    )
      return {
        tab,
        scope: 'vault' as const,
        options: { enabled: true, path: vault.path },
      };
    return {
      tab,
      scope: override ? tab!.id : undefined,
      options,
    };
  };
  const panelId = (
    extensionId: string,
    window: BrowserWindow,
    scope?: number | 'vault',
  ) =>
    `extension:${profileId}:${extensionId}:${window.id}:${scope === undefined ? 'global' : scope}`;
  const recordInput = (
    contents: WebContents,
    extensionId: string,
    window: BrowserWindow,
  ) => {
    const record = () =>
      gestures.set(`${extensionId}:${window.id}`, Date.now());
    contents.on('before-mouse-event', (_event, input) => {
      if (input.type === 'mouseDown') record();
    });
    contents.on('before-input-event', (_event, input) => {
      if (input.type === 'keyDown') record();
    });
  };
  const configureExtensionPage = (
    contents: WebContents,
    extension: Extension,
    window: BrowserWindow,
    available: () => boolean,
    menuVisible: () => boolean = () => true,
    contextType: 'POPUP' | 'SIDE_PANEL' = 'SIDE_PANEL',
  ) => {
    recordContext(contents, extension.id, window, contextType);
    ctx.store.tabToWindow.set(contents, window);
    contents.once('destroyed', () => ctx.store.tabToWindow.delete(contents));
    recordInput(contents, extension.id, window);
    const openLink = (destination: string) => {
      try {
        const link = new URL(destination);
        if (
          available() &&
          (link.protocol === 'https:' || link.protocol === 'http:')
        )
          void ctx.store
            .createTab({ url: link.href, windowId: window.id })
            .catch(() => {});
      } catch {
        /* Reject invalid or privileged destinations. */
      }
    };
    attachPanelContextMenu(contents, openLink, () => available() && menuVisible(), (params) =>
      api.getContextMenuItems(contents, params),
    );
    contents.setWindowOpenHandler(({ url: destination }) => {
      openLink(destination);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, destination) => {
      if (!destination.startsWith(`chrome-extension://${extension.id}/`)) {
        event.preventDefault();
        openLink(destination);
      }
    });
    contents.on('will-redirect', (event, destination) => {
      if (!destination.startsWith(`chrome-extension://${extension.id}/`))
        event.preventDefault();
    });
  };
  handle('windows.create', async (event, options) => {
    object(options);
    const extension =
      event.extension &&
      ctx.session.extensions.getExtension(event.extension.id);
    if (!extension) throw new Error('Extension is unavailable in this profile');
    const fields = new Set([
      'url',
      'type',
      'width',
      'height',
      'left',
      'top',
      'focused',
      'incognito',
    ]);
    if (
      Object.keys(options).some((key) => !fields.has(key)) ||
      options.type !== 'popup' ||
      options.incognito === true
    )
      throw new Error(
        'Only extension popup windows in the current profile are supported',
      );
    for (const key of ['focused', 'incognito'])
      if (options[key] !== undefined && typeof options[key] !== 'boolean')
        throw new Error('Invalid popup flag');
    const resource =
      Array.isArray(options.url) && options.url.length === 1
        ? options.url[0]
        : options.url;
    const url = extensionPanelURL(extension, resource);
    const current =
      ctx.store.tabToWindow.get(event.sender) || ctx.store.getCurrentWindow();
    const window =
      current && (ctx.store.tabToWindow.get(current.webContents) || current);
    const tab = window && ctx.store.getActiveTabFromWindow(window);
    if (!window || window.isDestroyed() || tab?.session !== ctx.session)
      throw new Error('No owning browser window in this profile');
    const dimension = (key: 'width' | 'height', fallback: number) => {
      const value = options[key];
      if (value === undefined) return fallback;
      if (
        !Number.isSafeInteger(value) ||
        (value as number) < 100 ||
        (value as number) > 2000
      )
        throw new Error('Invalid popup dimensions');
      return value as number;
    };
    const position: { x?: number; y?: number } = {};
    for (const [key, coordinate] of [
      ['left', 'x'],
      ['top', 'y'],
    ] as const) {
      const value = options[key];
      if (value !== undefined) {
        if (!Number.isSafeInteger(value) || Math.abs(value as number) > 100000)
          throw new Error('Invalid popup position');
        position[coordinate] = value as number;
      }
    }
    const popup = new BrowserWindow({
      title: extension.name,
      parent: window,
      show: false,
      width: dimension('width', 420),
      height: dimension('height', 640),
      ...position,
      webPreferences: {
        session: ctx.session,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
      },
    });
    const available = () =>
      !window.isDestroyed() &&
      !!ctx.session.extensions.getExtension(extension.id);
    const contents = popup.webContents;
    const removed = { id: contents.id, windowId: popup.id };
    configureExtensionPage(contents, extension, window, available, () => true, 'POPUP');
    popups.set(popup, extension.id);
    popupWindows.set(contents, popup);
    const close = () => {
      if (!popup.isDestroyed()) popup.destroy();
    };
    window.once('closed', close);
    popup.once('closed', () => {
      popups.delete(popup);
      popupWindows.delete(contents);
      window.removeListener('closed', close);
      if (ctx.store.lastFocusedWindowId === popup.id && !window.isDestroyed())
        ctx.store.lastFocusedWindowId = window.id;
      // Extensions wait for this to know their popup was closed.
      if (ctx.session.extensions.getExtension(extension.id))
        ctx.router.sendEvent(extension.id, 'tabs.onRemoved', removed.id, {
          windowId: removed.windowId,
          isWindowClosing: true,
        });
    });
    ctx.store.addWindow(popup);
    try {
      await popup.loadURL(url);
      if (!available() || popup.isDestroyed())
        throw new Error('Extension popup was closed');
      if (options.focused === false) popup.showInactive();
      else popup.show();
      if (!getWindowHandler)
        throw new Error('Extension window adapter needs dependency review');
      const details = {
        ...getWindowHandler.callback(event, popup.id),
        type: 'popup',
      };
      ctx.store.windowDetailsCache.set(popup.id, details);
      return details;
    } catch (error) {
      close();
      throw error;
    }
  });
  const refresh = () => {
    const wanted = new Set<string>();
    for (const extension of loaded()) {
      for (const window of ctx.store.windows) {
        if (window.isDestroyed()) continue;
        const host = sidebarPanelHostFor(window);
        if (!host) continue;
        const scopes: Array<number | 'vault' | undefined> = [
          undefined,
          ...(extensionPanelDefaults(extension).openOnAction
            ? ['vault' as const]
            : []),
          ...(tabOptions.get(extension.id)?.keys() || []),
        ];
        for (const scope of scopes) {
          if (
            typeof scope === 'number' &&
            ctx.store.tabToWindow.get(ctx.store.getTabById(scope)!) !== window
          )
            continue;
          const options =
            scope === 'vault'
              ? { enabled: true, path: extensionPanelDefaults(extension).path }
              : getOptions(extension, scope);
          // The reviewed vault mode replaces Bitwarden's empty placeholder.
          if (
            scope === undefined &&
            extensionPanelDefaults(extension).openOnAction &&
            options.path === extension.manifest.side_panel?.default_path
          )
            continue;
          if (!options.path || options.enabled === false) continue;
          let url: string;
          try {
            url = extensionPanelURL(extension, options.path);
          } catch {
            continue;
          }
          const key = panelId(extension.id, window, scope);
          wanted.add(key);
          const details = () => ({
            windowId: window.id,
            ...(typeof scope === 'number' && { tabId: scope }),
            path: options.path,
          });
          host.register({
            info: {
              id: key,
              title: extension.name,
              kind: 'extension',
              key: `extension:${extension.id}`,
            },
            manage: manage
              ? () =>
                  manage(
                    window,
                    currentOptions(extension, window).tab,
                    extension.id,
                  )
              : undefined,
            groupId: `extension:${extension.id}`,
            contentKey: `${url}:${extensionGenerations.get(extension.id) || 0}`,
            available: () => {
              const current = currentOptions(extension, window);
              return Boolean(
                host.activeSession === ctx.session &&
                current.tab &&
                current.scope === scope &&
                current.options.enabled !== false,
              );
            },
            createView: () => {
              const view = new WebContentsView({
                webPreferences: {
                  session: ctx.session,
                  sandbox: true,
                  contextIsolation: true,
                  nodeIntegration: false,
                  webSecurity: true,
                },
              });
              configureExtensionPage(
                view.webContents,
                extension,
                window,
                () => {
                  const current = currentOptions(extension, window);
                  return (
                    !window.isDestroyed() &&
                    host.activeSession === ctx.session &&
                    !!current.tab &&
                    current.scope === scope &&
                    current.options.enabled !== false
                  );
                },
                () => view.getVisible(),
              );
              void view.webContents.loadURL(url).catch(() => {});
              return view;
            },
            opened: () =>
              ctx.router.sendEvent(
                extension.id,
                'sidePanel.onOpened',
                details(),
              ),
            closed: () =>
              ctx.router.sendEvent(
                extension.id,
                'sidePanel.onClosed',
                details(),
              ),
          });
          registered.set(key, {
            window,
            panelId: key,
            extensionId: extension.id,
          });
        }
      }
    }
    for (const [key, entry] of registered)
      if (!wanted.has(key)) {
        if (!entry.window.isDestroyed())
          sidebarPanelsFor(entry.window).remove(entry.panelId);
        registered.delete(key);
      }
  };
  const extensionFor = (event: ExtensionEvent) => {
    const extension = event.extension;
    if (
      !extension ||
      !ctx.session.extensions.getExtension(extension.id) ||
      !extension.manifest.permissions?.includes('sidePanel')
    )
      throw new Error('Unknown extension or missing sidePanel permission');
    return extension;
  };
  const target = (options: Record<string, unknown>) => {
    if ((options.tabId === undefined) === (options.windowId === undefined))
      throw new Error('Specify one tabId or windowId');
    const tab =
      options.tabId === undefined
        ? undefined
        : ctx.store.getTabById(id(options.tabId));
    const window =
      options.windowId === undefined
        ? tab && ctx.store.tabToWindow.get(tab)
        : ctx.store.getWindowById(id(options.windowId));
    if (!window || window.isDestroyed() || !ctx.store.windows.has(window))
      throw new Error('Side panel target is outside this profile');
    if (tab && ctx.store.getActiveTabFromWindow(window) !== tab)
      throw new Error('Side panel target tab is not active');
    return window;
  };
  const open = (extension: Extension, window: BrowserWindow) => {
    refresh();
    const current = currentOptions(extension, window);
    if (!current.options.path || current.options.enabled === false)
      throw new Error('Side panel is disabled or has no path');
    sidebarPanelsFor(window).activate(
      panelId(extension.id, window, current.scope),
    );
  };
  panelOpeners.set(api, (extensionId, window) => {
    const extension = ctx.session.extensions.getExtension(extensionId);
    const host = sidebarPanelHostFor(window);
    if (
      !extension ||
      !extension.manifest.permissions?.includes('sidePanel') ||
      window.isDestroyed() ||
      !ctx.store.windows.has(window) ||
      !host ||
      host.activeSession !== ctx.session
    )
      throw new Error('Extension panel is unavailable in this group');
    open(extension, window);
  });
  const apiOptions = { permission: 'sidePanel' };
  handle(
    'sidePanel.getOptions',
    (event, options = {}) => {
      object(options);
      const tabId = options.tabId === undefined ? undefined : id(options.tabId);
      if (tabId !== undefined && !ctx.store.getTabById(tabId))
        throw new Error('Unknown side panel tab');
      return getOptions(extensionFor(event), tabId);
    },
    apiOptions,
  );
  handle(
    'sidePanel.setOptions',
    (event, options) => {
      object(options);
      const extension = extensionFor(event);
      const tabId = options.tabId === undefined ? undefined : id(options.tabId);
      if (tabId !== undefined && !ctx.store.getTabById(tabId))
        throw new Error('Unknown side panel tab');
      if (options.enabled !== undefined && typeof options.enabled !== 'boolean')
        throw new Error('Invalid side panel enabled flag');
      if (options.path !== undefined)
        extensionPanelURL(extension, options.path as string);
      const patch: PanelOptions = {
        ...(options.enabled !== undefined && {
          enabled: options.enabled as boolean,
        }),
        ...(options.path !== undefined && { path: options.path as string }),
      };
      if (tabId === undefined) {
        globalOptions.set(extension.id, {
          ...globalOptions.get(extension.id),
          ...patch,
        });
        save(extension.id);
      } else {
        const tabs =
          tabOptions.get(extension.id) || new Map<number, PanelOptions>();
        tabs.set(tabId, { ...tabs.get(tabId), ...patch });
        tabOptions.set(extension.id, tabs);
      }
      refresh();
    },
    apiOptions,
  );
  handle(
    'sidePanel.getPanelBehavior',
    (event) => ({
      openPanelOnActionClick: actionOpensPanel(extensionFor(event).id),
    }),
    apiOptions,
  );
  handle(
    'sidePanel.setPanelBehavior',
    (event, options) => {
      object(options);
      if (
        options.openPanelOnActionClick !== undefined &&
        typeof options.openPanelOnActionClick !== 'boolean'
      )
        throw new Error('Invalid side panel behavior');
      const extension = extensionFor(event);
      behaviors.set(extension.id, options.openPanelOnActionClick === true);
      save(extension.id);
    },
    apiOptions,
  );
  handle('sidePanel.getLayout', () => ({ side: 'right' }), apiOptions);
  handle(
    'sidePanel.open',
    (event, options) => {
      object(options);
      const extension = extensionFor(event);
      const window = target(options);
      if (
        Date.now() - (gestures.get(`${extension.id}:${window.id}`) || 0) >
        5000
      )
        throw new Error('sidePanel.open requires a user gesture');
      // A browser-owned vault fallback must not override an extension's explicit
      // disabled options when it calls the standard sidePanel API itself.
      const optionsForTab = getOptions(
        extension,
        ctx.store.getActiveTabFromWindow(window)?.id,
      );
      if (optionsForTab.enabled === false || !optionsForTab.path)
        throw new Error('Side panel is disabled or has no path');
      open(extension, window);
    },
    apiOptions,
  );
  handle(
    'sidePanel.close',
    (event, options) => {
      object(options);
      const extension = extensionFor(event);
      const window = target(options);
      const host = sidebarPanelsFor(window);
      const state = host.state();
      const ids = state.openedPanels?.map((panel) => panel.id) || [
        state.activeId || '',
      ];
      for (const id of ids)
        if (registered.get(id)?.extensionId === extension.id) host.close(id);
    },
    apiOptions,
  );
  const activate = ctx.router.handlers.get('browserAction.activate');
  if (!activate)
    throw new Error('Extension toolbar adapter needs dependency review');
  const originalActivate = activate.callback;
  activate.callback = (event, details) => {
    const tab = ctx.store.getTabById(details?.tabId);
    const window = tab && ctx.store.tabToWindow.get(tab);
    const extension = ctx.session.extensions.getExtension(details?.extensionId);
    if (
      !event.extension &&
      event.type === 'frame' &&
      window &&
      event.sender === window.webContents &&
      details?.eventType === 'click' &&
      extension
    ) {
      gestures.set(`${extension.id}:${window.id}`, Date.now());
      if (
        actionOpensPanel(extension.id) &&
        extension.manifest.permissions?.includes('sidePanel')
      ) {
        open(extension, window);
        return;
      }
    }
    return originalActivate(event, details);
  };
  // A native extension menu choice is a user gesture, including worker handlers.
  api.on('context-menu-clicked', ({ extensionId, webContents }) => {
    const window = ctx.store.tabToWindow.get(webContents);
    if (window && !window.isDestroyed() && webContents.session === ctx.session)
      gestures.set(`${extensionId}:${window.id}`, Date.now());
  });
  api.on('browser-action-popup-created', (popup) => {
    if (popup.browserWindow && popup.parent) {
      recordContext(popup.browserWindow.webContents, popup.extensionId, popup.parent, 'POPUP');
      recordInput(
        popup.browserWindow.webContents,
        popup.extensionId,
        popup.parent,
      );
    }
  });
  const restore = (extension: Extension) => {
    const saved = settings?.[`${profileId}:${extension.id}`];
    if (saved?.options && typeof saved.options === 'object') {
      const options: PanelOptions = {};
      if (typeof saved.options.enabled === 'boolean')
        options.enabled = saved.options.enabled;
      if (typeof saved.options.path === 'string') {
        try {
          extensionPanelURL(extension, saved.options.path);
          options.path = saved.options.path;
        } catch {
          /* Discard stale or invalid resources. */
        }
      }
      globalOptions.set(extension.id, options);
    }
    // Older saves recorded false merely because the worker disabled its blank
    // side panel. The reviewed Bitwarden package never sets action behavior.
    const legacyBitwardenDefault =
      extensionPanelDefaults(extension).openOnAction &&
      saved?.openPanelOnActionClick === false &&
      !saved.actionBehaviorExplicit;
    if (
      typeof saved?.openPanelOnActionClick === 'boolean' &&
      !legacyBitwardenDefault
    )
      behaviors.set(extension.id, saved.openPanelOnActionClick);
  };
  ctx.session.extensions.on('extension-loaded', (_event, extension) => {
    extensionGenerations.set(
      extension.id,
      (extensionGenerations.get(extension.id) || 0) + 1,
    );
    restore(extension);
    refresh();
  });
  ctx.session.extensions.on('extension-unloaded', (_event, extension) => {
    for (const [popup, extensionId] of popups)
      if (extensionId === extension.id && !popup.isDestroyed()) popup.destroy();
    globalOptions.delete(extension.id);
    tabOptions.delete(extension.id);
    behaviors.delete(extension.id);
    refresh();
  });
  let pendingActiveUpdate = false;
  ctx.store.on('active-tab-changed', () => {
    refresh();
    // The adapter clears every other tab's active flag after this event.
    // Restore the active tab of each other window before the next IPC request.
    if (pendingActiveUpdate || ctx.store.windows.size < 2) return;
    pendingActiveUpdate = true;
    queueMicrotask(() => {
      pendingActiveUpdate = false;
      for (const owner of ctx.store.windows) {
        const tab = ctx.store.getActiveTabFromWindow(owner);
        if (!tab || ctx.store.tabToWindow.get(tab) !== owner) continue;
        const details = ctx.store.tabDetailsCache.get(tab.id);
        if (details) details.active = true;
      }
    });
  });
  ctx.store.on('window-added', refresh);
  // Full-page onboarding runs in a regular tab. Only trusted native input in
  // the active extension document counts for that extension and owning window.
  const observedTabs = new WeakSet<WebContents>();
  ctx.store.on('tab-added', (tab: WebContents) => {
    refresh();
    if (tab.session !== ctx.session || !tab.on || observedTabs.has(tab)) return;
    observedTabs.add(tab);
    let extensionId = extensionDocumentId(tab.getURL());
    tab.on('did-navigate', (_, url) => {
      extensionId = extensionDocumentId(url);
    });
    const record = () => {
      if (!extensionId) return;
      const owner = ctx.store.tabToWindow.get(tab);
      if (
        owner && !owner.isDestroyed() &&
        ctx.store.getActiveTabFromWindow(owner) === tab &&
        extensionDocumentId(tab.getURL()) === extensionId &&
        ctx.session.extensions.getExtension(extensionId)
      )
        gestures.set(`${extensionId}:${owner.id}`, Date.now());
    };
    tab.on('before-mouse-event', (_, input) => { if (input.type === 'mouseDown') record(); });
    tab.on('before-input-event', (_, input) => { if (input.type === 'keyDown') record(); });
  });
  ctx.store.on('tab-removed', (tabId: number) => {
    for (const tabs of tabOptions.values()) tabs.delete(tabId);
    refresh();
  });
  for (const extension of loaded()) restore(extension);
  refresh();
}
