import { registerBrowserLock, registerLockWorkspace } from './browserLock';
import { registerDeviceWindow, revealDevices } from './devices';
import { isDeviceLink } from '../browser/devices';
import { localDocumentURL } from './localDocuments';
import { isLocalFileURL, browserDocumentPath, localPathURL } from '../utils/localFileURL';
import { MCP_APPROVAL_LINK, focusMCPApproval } from './mcpApproval';
import { openTabReference } from './tabReferences';
import { parseTabReference } from '../browser/tabReferences';
import {registerHookVisualWindow} from './hookVisuals';
import { saveBrowserEnergy } from './energySaver';
import { showAppToast, dismissAppToast } from './appToast';
import { startLowBatteryNotifications } from './lowBattery';
import { registerAppThemeWindow, refreshAppThemes, whenAppThemeReady } from './appTheme';
/* eslint global-require: off, no-console: off, promise/always-return: off */

/**
 * This module executes inside of electron's main process. You can start
 * electron renderer process from here and communicate with the other processes
 * through IPC.
 *
 * When running `npm run build` or `npm run build:main`, this file is compiled
 * to `./src/main.js` using webpack. This gives us some performance wins.
 */
import path from 'path';
import { randomUUID } from 'crypto';
import {
  app,
  BrowserWindow,
  BrowserWindowConstructorOptions,
  ipcMain,
  dialog,
  nativeTheme,
  shell,
  screen,
} from 'electron';
import log from 'electron-log';
import { installShellRecovery } from './shellRecovery';
import fs from 'fs';
import {
  registerHookMarketplace,
  openInstalledSiteHook,
  hookDestinationsFor,
  queueHookInstallLink,
  deliverHookInstallLinks,
} from './hookMarketplace';
import { onWindowClosed, windowOwnsContents } from './windowLifecycle';
import {
  initializeLocalStorage,
  safeStorage,
  localStorageStatus,
  confirmLocalStorageLaunch,
} from './localStorage';
import { STORAGE_OS_IDENTITY } from './storageIdentity';
import { registerAccountSync } from './sync/register';
import { explainSecureStorage } from './storageWelcome';
import { saveWindowSession, restoreWindowSession, type WindowSessionEntry } from './windowSession';
import { rememberWindowSize, restoreWindowSize } from './windowSize';
import { version as projectVersion } from '../../package.json';
import { restrictPackagedDebugging } from './runtimeSecurity';
import { registerGroupLocks, refreshGroupLockSupport, getGroupLocks } from './groupLocks';
import { registerWebsitePush, websitePush } from './webPush';
import { getGroupRemovalJournal } from './groupRemoval';
import { validateAdvanced } from '../browser/advancedPreferences';
import { configureDNS, registerAdvancedLifecycle, prepareWorkerNetwork } from './advancedPreferences';
import { getBrowserPreferences, registerPreferences, onBrowserPreferencesChanged } from './preferences';
import { browserUserAgent } from './browserIdentity';
import { registerPasswordManager, revokeAuthorizations } from './passwordManager';
import { registerPasskeys } from './passkeys';
import { startProtectedMedia } from './protectedMedia';
import {
  configurePrivateWindowFactory,
  attachPrivateWindow,
} from './privateBrowsing';
import { registerPrivateBrowserWindow } from './browserWindows';
import { isSiteDeveloperEditor } from './siteDeveloperWindow';
import { registerHookLanguage } from './hookLanguage';
import { registerActivity } from './activity';
import { registerEmail } from './email';
import { registerBrowserMigration } from './browserMigration';
import { registerAppUpdates, startAppUpdates } from './appUpdates';
import { registerSidebarPanelWindow } from './sidebarPanels';
import { registerSystemSpaceRetention } from './systemSpaceRetention';
import { registerHistory } from './history';
import { registerSearchSuggestions } from './searchSuggestions';
import MenuBuilder from './menu';
import { registerExtensionIconProtocol } from './extensions';
import { consolidateExtensionWarnings } from './extensionWarnings';
import { registerNativeUi } from './nativeUi';
import { registerFavoritesLayoutToast } from './favoritesLayoutToast';
import { registerDownloadLibrary, registerDownloadTracking } from './downloads';
import { registerBrowser } from './browser';
import { registerBrowserWindows } from './browserWindows';
import { resolveHtmlPath } from './util';
import { protectWindowNavigation } from './windowNavigation';
import { NewWindowParams, View } from '../types';
import { MAIN_WINDOW } from '../utils/constant';
import { eventBus } from '../utils/EventBus';
import { registerWindowCommands } from './windowCommands';
import { registerTelemetry } from './telemetry';
import { registerTaskManagerWindow } from './taskManager';

app.setName(STORAGE_OS_IDENTITY);
if (!app.isPackaged && process.env.KUDIUM_DUMMY) {
  app.setPath(
    'userData',
    path.join(app.getPath('appData'), 'Kudium Browser Demo')
  );
}

app.setAboutPanelOptions({
  applicationName: 'Kudium Browser',
  applicationVersion: app.isPackaged ? app.getVersion() : projectVersion,
  version: '',
  copyright: `Copyright © ${new Date().getFullYear()} Kudium LTD`,
  website: 'https://browser.kudium.com',
  iconPath: app.isPackaged
    ? path.join(process.resourcesPath, 'assets/app-icon.png')
    : path.join(__dirname, '../../assets/app-icon.png'),
});

restrictPackagedDebugging();
consolidateExtensionWarnings();

// Out-of-process frames can fall back to the app identity rather than the
// tab/session override. Set this before any renderer or session is created.
app.userAgentFallback = browserUserAgent(app.userAgentFallback);
try {
  const saved = JSON.parse(
    fs.readFileSync(
      path.join(app.getPath('userData'), 'browser-preferences.json'),
      'utf8'
    )
  );
  if (!validateAdvanced(saved.advanced || {}).hardwareAcceleration)
    app.disableHardwareAcceleration();
} catch {
  /* First launch uses default acceleration. */
}
registerAdvancedLifecycle();

const browserPreload = app.isPackaged
  ? path.join(__dirname, 'preload.js')
  : path.join(__dirname, '../../.erb/dll/preload.js');
const activeWindows: Partial<Record<string, BrowserWindow | null>> = {};
const externalLinks: { url: string; activeGroup: boolean }[] = [];
const referenceLinks: string[] = [];
let tabRequestsReady = false;
let quitting = false;
const sessionFile = () => path.join(app.getPath('userData'), 'browser-windows.json');
const saveSession = () => saveWindowSession(sessionFile(), browserWindows.sessionHosts());
app.on('before-quit', () => {
  if (!quitting && activeWindows.main) saveSession();
  quitting = true;
});
// Local process diagnostics only. Never log page URLs, titles or call content.
const reportProcessEvent = (event: string, fields: Record<string, string | number>) =>
  log.warn(event, { version: app.getVersion(), ...fields });
app.on('child-process-gone', (_, { type, reason, exitCode }) => {
  if (!quitting && reason !== 'clean-exit')
    reportProcessEvent('Browser child process exited', { type, reason, exitCode });
});
let createAdditionalWindow: () => Promise<BrowserWindow>;
const browserWindows = registerBrowserWindows(() => createAdditionalWindow());
const isBrowserChrome = (contents: import('electron').WebContents) =>
  Object.entries(activeWindows).some(
    ([key, window]) =>
      (key === 'main' || key.startsWith('browser-')) &&
      windowOwnsContents(window, contents)
  );
let finishStorageStartup: () => void;
const storageReady = new Promise<void>((resolve) => {
  finishStorageStartup = resolve;
});
let storageStartup: Promise<void> | undefined;
const startStorage = (window: BrowserWindow) => {
  if (!storageStartup) {
    storageStartup = (async () => {
      try {
        if (await explainSecureStorage(window)) await initializeLocalStorage();
        if (!window.isDestroyed()) confirmLocalStorageLaunch();
      } catch (error) {
        log.error(
          'Secure storage startup failed; browsing remains available.',
          error
        );
      } finally {
        finishStorageStartup();
        refreshGroupLockSupport().catch(() => {});
      }
    })();
  }
};
ipcMain.handle('browser-storage-ready', async (event) => {
  if (
    event.senderFrame !== event.sender.mainFrame ||
    !Object.values(activeWindows).some(
      (window) => window?.webContents === event.sender
    )
  )
    throw new Error('Untrusted storage request.');
  await storageReady;
  return localStorageStatus();
});
const deliverExternalLinks = () => {
  const host = activeWindows.main;
  if (!tabRequestsReady || !host || host.isDestroyed()) return;
  while (referenceLinks.length) openTabReference(referenceLinks.shift()!, host);
  while (externalLinks.length) {
    const { url, activeGroup } = externalLinks.shift()!;
    if (activeGroup) {
      host.webContents.send('browser-tab-request', {
        action: 'open-external',
        url,
      });
    } else {
      host.webContents.send('browser-tab-request', {
        action: 'create',
        app: {
          id: randomUUID(),
          sessionId: randomUUID(),
          name: new URL(url).hostname,
          url,
          icon: '',
        },
      });
    }
  }
};
if (process.env.NODE_ENV === 'production') {
  const sourceMapSupport = require('source-map-support');
  sourceMapSupport.install();
}
const isDebug =
  process.env.NODE_ENV === 'development' || process.env.DEBUG_PROD === 'true';

export const createNewWindow = async ({
  options = {},
  view = 'main',
  isChild = false,
  intent,
  preferencesSection,
  additional = false,
  privateSession,
}: NewWindowParams, restored?: WindowSessionEntry) => {
  await app.whenReady();
  if (view === 'add-app' && intent !== 'edit') {
    if (!activeWindows.main) await createNewWindow({ view: 'main' });
    const focused = BrowserWindow.getFocusedWindow();
    const host = focused && isBrowserChrome(focused.webContents) ? focused : activeWindows.main;
    if (host) {
      host.show();
      host.focus();
      const command = () =>
        setTimeout(() => {
          if (!host.isDestroyed())
            host.webContents.send(
              'browser-shortcut',
              intent === 'new-session' ? 'new-session' : 'command'
            );
        }, 50);
      if (host.webContents.isLoadingMainFrame())
        host.webContents.once('did-finish-load', command);
      else command();
    }
    return undefined;
  }
  const focusedWindow = BrowserWindow.getFocusedWindow();
  const preferencesOwner =
    view === 'settings' &&
    Object.entries(activeWindows).find(
      ([key, window]) =>
        (key === 'main' || key.startsWith('browser-')) &&
        window === focusedWindow
    )?.[1];
  const parentWindow =
    view === 'task-manager'
      ? (options.parent instanceof BrowserWindow ? options.parent : undefined) || (focusedWindow && isBrowserChrome(focusedWindow.webContents) ? focusedWindow : activeWindows.main)
      : view === 'settings'
      ? preferencesOwner ||
        activeWindows.settings?.getParentWindow() ||
        activeWindows[MAIN_WINDOW.view]
      : isChild && activeWindows[MAIN_WINDOW.view];

  if (view === 'task-manager' && activeWindows[view] && activeWindows[view]!.getParentWindow() !== parentWindow) {
    // A fresh renderer prevents regular/private task details persisting across owners.
    activeWindows[view]!.destroy();
  }
  if (activeWindows[view] && !additional) {
    const existing = activeWindows[view]!;
    if (view === 'settings' && parentWindow && !parentWindow.isDestroyed()) {
      existing.setParentWindow(parentWindow);
      refreshAppThemes();
      if (parentWindow.isMinimized()) parentWindow.restore();
    }
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    if (view === 'settings' && preferencesSection) {
      const selectSection = () =>
        existing.webContents.send('preferences-section', preferencesSection);
      if (existing.webContents.isLoadingMainFrame())
        existing.webContents.once('did-finish-load', selectSection);
      else selectSection();
    }
    return undefined;
  }

  const RESOURCES_PATH = app.isPackaged
    ? path.join(process.resourcesPath, 'assets')
    : path.join(__dirname, '../../assets');
  const getAssetPath = (...paths: string[]): string =>
    path.join(RESOURCES_PATH, ...paths);

  const sizeFile = path.join(
    app.getPath('userData'),
    'browser-window-size.json'
  );
  const savedSize =
    view === 'main' && !additional
      ? restoreWindowSize(sizeFile, screen.getPrimaryDisplay().workAreaSize)
      : undefined;

  if (!privateSession && view === 'main') registerExtensionIconProtocol();
  const newWindow = new BrowserWindow({
    show: false,
    title: privateSession ? 'Private — Kudium Browser' : 'Kudium Browser',
    width: savedSize?.width ?? 1160,
    height: savedSize?.height ?? 950,
    ...(restored ? { ...restored.bounds, center: false } : { center: true }),
    backgroundColor: '#00000000',
    ...(process.platform === 'darwin' && {
      titleBarStyle: 'hiddenInset' as const,
      // Centres the window buttons on the 36px top line (.sidebar-navigation, .browser-chrome).
      ...(view === 'main' && { trafficLightPosition: { x: 12, y: 11 } }),
      vibrancy: nativeTheme.prefersReducedTransparency
        ? undefined
        : ('sidebar' as const),
      visualEffectState: 'followWindow' as const,
    }),
    ...(parentWindow && { parent: parentWindow }),
    icon: getAssetPath('app-icon.png'),
    webPreferences: {
      ...(privateSession && { session: privateSession }),
      spellcheck: true,
      webSecurity: true,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webviewTag: false,
      preload: browserPreload,
    },
    ...options,
  });

  if (view === 'main') registerLockWorkspace(newWindow);
  if(view==='main')registerHookVisualWindow(newWindow);
  registerAppThemeWindow(newWindow, {
    producer: view === 'main',
    source: () =>
      newWindow.getParentWindow() || activeWindows.main || undefined,
  });
  if (view === 'task-manager') {
    registerTaskManagerWindow(newWindow);
    newWindow.setTitle('Task Manager — Kudium Browser');
    newWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && ((input.meta || input.control) && input.key.toLowerCase() === 'w')) {
        event.preventDefault(); newWindow.close();
      }
    });
  }
  if (view === 'settings') {
    registerHookMarketplace(newWindow, () => {
      const owner = newWindow.getParentWindow();
      return owner && !owner.isDestroyed()
        ? hookDestinationsFor(owner.webContents)
        : [];
    }, { installInPreferences: true, openSiteEditor: (target, hookId) => {
      const owner = newWindow.getParentWindow();
      if (!owner || owner.isDestroyed()) throw new Error('The browser window was closed.');
      openInstalledSiteHook(owner.webContents, target, hookId);
    } });
  }
  if (view === 'main') registerSidebarPanelWindow(newWindow);
  const windowKey = additional ? `browser-${newWindow.id}` : view;
  activeWindows[windowKey] = newWindow;
  if (savedSize) rememberWindowSize(newWindow, sizeFile);
  if (process.platform === 'darwin')
    app.dock?.setIcon(getAssetPath('app-icon.png'));
  if (view === 'downloads')
    newWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || !(input.meta || input.control)) return;
      if (input.key.toLowerCase() === 'w') {
        event.preventDefault();
        newWindow.close();
      }
      if (input.key.toLowerCase() === 'f') {
        event.preventDefault();
        newWindow.webContents.send('browser-shortcut', 'find');
      }
    });
  if (privateSession) {
    const privateWindows = registerPrivateBrowserWindow(newWindow, async () => {
      const created = await createNewWindow({
        view: 'main',
        additional: true,
        privateSession,
      });
      if (!created) throw new Error('Could not create a private window.');
      return created;
    });
    attachPrivateWindow(newWindow, privateSession);
    if (!privateWindows.hasOtherWindows(newWindow)) {
      registerBrowser(newWindow, storageReady);
      newWindow.on('close', (event) => {
        if (!quitting && privateWindows.hasOtherWindows(newWindow)) {
          event.preventDefault();
          newWindow.hide();
        }
      });
    }
  }
  if (view === 'main' && !additional) {
    browserWindows.register(newWindow, 'workspace', [], [], restored?.selectedId);
    tabRequestsReady = false;
    newWindow.webContents.on('did-start-loading', () => {
      tabRequestsReady = false;
    });
    registerBrowser(newWindow, storageReady);
  }
  if (additional && restored && !privateSession && view === 'main') {
    browserWindows.register(newWindow, restored.groups.length ? 'groups' : 'workspace',
      restored.groups, [], restored.selectedId);
  }
  if (process.platform === 'darwin') {
    const updateMaterial = () => {
      if (newWindow.isDestroyed()) return;
      newWindow.setVibrancy(
        nativeTheme.prefersReducedTransparency ||
          nativeTheme.shouldUseHighContrastColors
          ? null
          : 'sidebar'
      );
    };
    nativeTheme.on('updated', updateMaterial);
    updateMaterial();
    onWindowClosed(newWindow, () =>
      nativeTheme.removeListener('updated', updateMaterial)
    );
  }

  const documentURL = `${resolveHtmlPath('index.html', view)}${
    privateSession ? '&private=1' : ''
  }`;
  if (!privateSession && (view === 'main' || view === 'settings')) registerDeviceWindow(newWindow, view, documentURL);
  const initialURL = preferencesSection
    ? `${documentURL}#${preferencesSection}`
    : documentURL;
  protectWindowNavigation(
    newWindow.webContents,
    documentURL,
    async (url, groupId) => {
      if (view === 'main' && /^https?:/i.test(url)) {
        if (!newWindow.isDestroyed())
          newWindow.webContents.send('browser-tab-request', { action: 'open-sidebar', url, ...(groupId && { groupId }) });
      } else await shell.openExternal(url);
    },
    view === 'main'
  );
  newWindow.once('ready-to-show', async () => {
    if (view === 'main') {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([whenAppThemeReady(newWindow), new Promise<void>(resolve => { timer = setTimeout(resolve, 500); })]);
      if (timer) clearTimeout(timer);
    }
    if (newWindow.isDestroyed() || activeWindows[windowKey] !== newWindow) return;
    if (restored?.maximized ?? savedSize?.maximized) newWindow.maximize();
    if (process.env.START_MINIMIZED || restored?.minimized) {
      activeWindows[windowKey]!.minimize();
    } else {
      if (restored && !restored.focused) newWindow.showInactive();
      else newWindow.show();
      if (restored?.fullscreen) newWindow.setFullScreen(true);
    }
    // Let the real browser paint before prompting for or accessing Keychain.
    if (view === 'main' && !additional) startStorage(newWindow);
  });

  if (view === 'main')
    installShellRecovery(newWindow, documentURL, () => quitting, reportProcessEvent);
  void newWindow.loadURL(initialURL).catch(error => {
    if (!newWindow.isDestroyed()) log.error('Browser window failed to load', error);
  });

  onWindowClosed(newWindow, () => {
    activeWindows[windowKey] = null;
  });

  if (view === 'main' && !additional) {
    newWindow.on('close', (event) => {
      if (!quitting && !browserWindows.hasOtherWindows(newWindow)) saveSession();
      if (!quitting && browserWindows.hasOtherWindows(newWindow)) {
        event.preventDefault();
        newWindow.hide();
      }
    });
  }
  if (view === 'main' && additional) MenuBuilder.setupContextMenu(newWindow);
  if (!parentWindow && view === 'main' && !additional) {
    const menuBuilder = new MenuBuilder({
      mainWindow: newWindow,
      createNewWindow,
    });
    menuBuilder.buildMenu();
    startAppUpdates();
  }
  return newWindow;
};

createAdditionalWindow = async () => {
  const created = await createNewWindow({ view: 'main', additional: true });
  if (!created) throw new Error('Could not create a browser window.');
  return created;
};
configurePrivateWindowFactory(async (privateSession) => {
  const created = await createNewWindow({
    view: 'main',
    additional: true,
    privateSession,
  });
  if (!created) throw new Error('Could not create a private window.');
  return created;
});

const openExternalLink = (value: string) => {
  try {
    const url = new URL(value);
    if (value === MCP_APPROVAL_LINK || value === `${MCP_APPROVAL_LINK}/`) {
      const host = activeWindows.main;
      if (host && !host.isDestroyed()) focusMCPApproval(host);
      return;
    }
    if (isDeviceLink(value) && revealDevices()) return;
    if (isDeviceLink(value) || parseTabReference(value)) {
      if (referenceLinks.length < 100) referenceLinks.push(value);
    } else if (url.protocol === 'kudium:' && url.hostname === 'install-hook')
      queueHookInstallLink(value);
    else if (['http:', 'https:'].includes(url.protocol) || isLocalFileURL(value))
      externalLinks.push({ url: value, activeGroup: true });
    else return;
    if (app.isReady()) {
      createNewWindow(MAIN_WINDOW)
        .then(() => {
          const host = activeWindows.main;
          if (host?.isMinimized()) host.restore();
          host?.show();
          host?.focus();
          deliverExternalLinks();
          if (host) deliverHookInstallLinks(host);
        })
        .catch(() => log.error('Unable to open external link window'));
    }
  } catch {
    /* Ignore malformed external URLs. */
  }
};
ipcMain.on('browser-tab-requests-ready', (event) => {
  const host = activeWindows.main;
  if (
    !host ||
    event.sender !== host.webContents ||
    event.senderFrame !== host.webContents.mainFrame
  )
    return;
  tabRequestsReady = true;
  deliverExternalLinks();
});
app.on('open-url', (event, url) => {
  event.preventDefault();
  openExternalLink(url);
});
app.on('open-file', (event, filename) => {
  event.preventDefault();
  localDocumentURL(filename).then(openExternalLink).catch(() => log.warn('Unable to open local document.'));
});
if (app.isPackaged) app.setAsDefaultProtocolClient('kudium');
const hasInstanceLock = app.requestSingleInstanceLock();
if (!hasInstanceLock) app.quit();
else {
  app.on('second-instance', (_event, argv) => {
    const links = argv
      .map(value => localPathURL(value) && browserDocumentPath(value) ? localPathURL(value)! : value)
      .filter((value) => isDeviceLink(value) || /^(file:\/\/\/|https?:\/\/|kudium:\/\/(?:install-hook|mcp-approval|tab\/|group\/))/i.test(value));
    if (links.length) {
      links.forEach(openExternalLink);
      return;
    }
    const host = activeWindows.main;
    if (host?.isMinimized()) host.restore();
    host?.show();
    host?.focus();
  });
  process.argv
    .map(value => localPathURL(value) && browserDocumentPath(value) ? localPathURL(value)! : value)
    .filter((value) => isDeviceLink(value) || /^(file:\/\/\/|https?:\/\/|kudium:\/\/(?:install-hook|mcp-approval|tab\/|group\/))/i.test(value))
    .forEach(openExternalLink);
}

registerHistory((contents) =>
  Object.values(activeWindows).some(
    (window) => windowOwnsContents(window, contents)
  )
);
registerSearchSuggestions((contents) =>
  Object.values(activeWindows).some(
    (window) => windowOwnsContents(window, contents)
  )
);
registerDownloadTracking();
registerDownloadLibrary(
  () => {
    const focused = BrowserWindow.getFocusedWindow();
    const host = focused && browserWindows.contains(focused) ? focused : activeWindows.main;
    if (host && !host.isDestroyed()) {
      host.show();
      host.focus();
      host.webContents.send('browser-shortcut', 'downloads');
    }
  },
  (contents) =>
    Object.values(activeWindows).some(
      (window) => windowOwnsContents(window, contents)
    ),
  openExternalLink
);
registerPreferences(
  (section, personalDataScope, personalDataAction) => {
    const params = new URLSearchParams();
    if (personalDataScope) params.set('scope', personalDataScope);
    if (personalDataAction) params.set('action', personalDataAction);
    const preferencesSection = section === 'passwords' && params.size
      ? `${section}?${params}` : section;
    createNewWindow({
      view: 'settings',
      preferencesSection,
      options: { width: 1080, height: 800, minWidth: 760, minHeight: 600 },
    });
  },
  (contents) =>
    Object.values(activeWindows).some(
      (window) => windowOwnsContents(window, contents)
    ),
  (contents) => windowOwnsContents(activeWindows.settings, contents)
);

registerSystemSpaceRetention(storageReady);

registerAppUpdates(
  (contents) =>
    windowOwnsContents(activeWindows.settings, contents) ||
    isBrowserChrome(contents)
);

registerBrowserMigration(
  (contents) =>
    windowOwnsContents(activeWindows.settings, contents) ||
    isBrowserChrome(contents)
);
registerActivity((contents) => isBrowserChrome(contents));
registerEmail((contents) => isBrowserChrome(contents));
registerHookLanguage(
  (contents) => isBrowserChrome(contents) || isSiteDeveloperEditor(contents)
);
registerPasswordManager(
  (contents) =>
    windowOwnsContents(activeWindows.settings, contents) ||
    isBrowserChrome(contents)
);

registerNativeUi((contents) =>
  Object.values(activeWindows).some(
    (window) => windowOwnsContents(window, contents)
  ), isBrowserChrome
);
registerFavoritesLayoutToast((contents) =>
  Object.values(activeWindows).some((window) => windowOwnsContents(window, contents))
);

/** Window to Window communication */
eventBus.registerOnMain(ipcMain, activeWindows);

registerAccountSync(
  (window) =>
    window === activeWindows.main || window === activeWindows.settings,
  (window) => window === activeWindows.main,
  (window) => browserWindows.contains(window) && window !== activeWindows.main
);
registerWindowCommands(ipcMain, activeWindows, createNewWindow);
registerTelemetry((contents) =>
  Object.values(activeWindows).some(
    (window) => windowOwnsContents(window, contents)
  )
);

app.on('window-all-closed', () => {
  // Respect the OSX convention of having the application in memory even
  // after all windows have been closed
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app
  .whenReady()
  .then(async () => {
    // If using method B for the session you should first construct the BrowserWindow
    // const filter = { urls: ['*://*.google.com/*'] };
    // session.defaultSession.webRequest.onBeforeSendHeaders(
    //   filter,
    //   (details, callback) => {
    //     // details.requestHeaders['Origin'] = null;
    //     // details.headers['Origin'] = null;
    //     // details.headers['Access-Control-Allow-Origin'] = [
    //     //   'capacitor-electron://-',
    //     // ];
    //     callback?.({ requestHeaders: details.requestHeaders });
    //   }
    // );

    // createNewWindow(ADD_APP_WINDOW);
    if (!hasInstanceLock) return;
    registerBrowserLock(
      contents => windowOwnsContents(activeWindows.settings, contents),
      () => {
        try { getGroupLocks().revoke(); } finally { revokeAuthorizations(); }
      },
      browserPreload
    );
    void startProtectedMedia();
    await registerPasskeys();
    try {
      const locks = getGroupLocks();
      const removals = getGroupRemovalJournal();
      registerWebsitePush({
        storage: safeStorage, ready: storageReady,
        network: (target, profile) => prepareWorkerNetwork(target, getBrowserPreferences().advanced, profile),
        allowed: owner => getBrowserPreferences().permissions !== 'block' && !locks.locked(owner.group) &&
          (!owner.protectionGroup || !locks.locked(owner.protectionGroup)) &&
          !removals.blocks({ id: '', name: '', url: '', icon: '', sessionId:owner.group, spaceId:owner.space, sessionProfileId:owner.profile }),
      });
      locks.subscribe(() => websitePush?.recheck());
      onBrowserPreferencesChanged(() => websitePush?.recheck());
    } catch {
      log.warn('Website push is unavailable.');
    }
    const { advanced } = getBrowserPreferences();
    configureDNS(advanced);
    if (advanced.startupMode === 'pages')
      externalLinks.push(
        ...advanced.startupPages.map((url) => ({ url, activeGroup: false }))
      );
    const mainWindowConfig = MAIN_WINDOW;
    const [primary, ...others] = advanced.startupMode === 'restore'
      ? restoreWindowSession(sessionFile(), screen.getAllDisplays().map(display => display.workArea))
      : [];
    await createNewWindow(mainWindowConfig, primary);
    for (const entry of others) {
      if (quitting || !activeWindows.main) break;
      try {
        await createNewWindow({view: 'main', additional: true}, entry);
      } catch (error) {
        log.warn('Could not restore a browser window', error);
      }
    }
    if (!app.isPackaged && process.env.KUDIUM_DEMO_TOAST === '1') {
      setTimeout(() => {
        const owner = activeWindows.main;
        if (owner && !owner.isDestroyed()) void showAppToast(owner, {
          id: 'demo-low-battery', title: 'Low battery',
          message: '20% remaining. Connect your charger.',
          tone: 'warning',
          action: { label: 'Save energy', run: async () => {
            const result = await saveBrowserEnergy(owner);
            if (result && !owner.isDestroyed()) await showAppToast(owner, {
              id: 'energy-saved', title: 'Inactive groups collapsed',
              message: `${result.unloaded} tabs put to sleep${result.protected ? ` · ${result.protected} protected tabs kept awake` : ''}.`,
              tone: 'success',
            });
          } },
        });
      }, 4000);
    }
    startLowBatteryNotifications((percent) => {
      const owner = activeWindows.main;
      if (owner && !owner.isDestroyed()) void showAppToast(owner, {
        id: 'low-battery', title: 'Low battery',
        message: `${percent}% remaining. Connect your charger.`,
        tone: 'warning',
          action: { label: 'Save energy', run: async () => {
            const result = await saveBrowserEnergy(owner);
            if (result && !owner.isDestroyed()) await showAppToast(owner, {
              id: 'energy-saved', title: 'Inactive groups collapsed',
              message: `${result.unloaded} tabs put to sleep${result.protected ? ` · ${result.protected} protected tabs kept awake` : ''}.`,
              tone: 'success',
            });
          } },
      });
    }, {
      enabled: () => getBrowserPreferences().lowBatteryAlerts,
      onChange: listener => onBrowserPreferencesChanged(() => {
        if (!getBrowserPreferences().lowBatteryAlerts) dismissAppToast('low-battery');
        listener();
      }),
    });
    app.on('activate', () => {
      // On macOS it's common to re-create a window in the app when the
      // dock icon is clicked and there are no other windows open.
      if (activeWindows[mainWindowConfig.view] === null)
        createNewWindow(mainWindowConfig);
    });
  })
  .catch((error) => {
    log.error('Browser startup failed', error);
    dialog.showErrorBox(
      'Kudium Browser could not start',
      error instanceof Error ? error.message : String(error)
    );
  });

registerGroupLocks(
  (contents) =>
    isBrowserChrome(contents) ||
    windowOwnsContents(activeWindows.settings, contents) ||
    windowOwnsContents(activeWindows['add-app'], contents)
);
