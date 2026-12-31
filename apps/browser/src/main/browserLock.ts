import path from 'path';
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  webContents,
  powerMonitor,
  systemPreferences,
} from 'electron';
import type { WebContents } from 'electron';
import type {
  BrowserLockRequest,
  BrowserLockState,
} from '../browser/browserLock';
import { browserLocked, setBrowserLockAccess } from './browserLockAccess';
import { BrowserLockService } from './browserLockService';
import { mountLockCover } from './browserLockCover';
import { BrowserAutoLock } from './browserAutoLock';
import { aiActingOn } from './aiDialogs';

let service: BrowserLockService | undefined;
const workspaces = new WeakSet<BrowserWindow>();
let attach: ((win: BrowserWindow) => void) | undefined;
export function registerLockWorkspace(win: BrowserWindow) {
  workspaces.add(win);
  if (browserLocked()) attach?.(win);
}
let normalMenu: Menu | undefined;

export function installBrowserMenu(menu: Menu) {
  normalMenu = menu;
  if (!browserLocked()) Menu.setApplicationMenu(menu);
}

export function lockBrowser(setup: () => void) {
  if (service?.state().enabled) service.lock();
  else setup();
}

export function registerBrowserLock(
  settings: (contents: WebContents) => boolean,
  revoke: () => void,
  preload: string,
) {
  const nativeFocus =
    process.platform === 'darwin' || process.platform === 'win32';
  const gates = new Set<WebContents>();
  const surfaces = new Map<BrowserWindow, ReturnType<typeof mountLockCover>>();
  const automatic = new BrowserAutoLock(() => lock.lock());
  const covered = new Map<
    BrowserWindow,
    { opacity: number; enabled: boolean; visible: boolean; minimized: boolean }
  >();
  let previous: BrowserWindow | null = null;
  const conceal = (win: BrowserWindow) => {
    if (win.isDestroyed() || covered.has(win)) return;
    if (workspaces.has(win)) {
      attach?.(win);
      return;
    }
    covered.set(win, {
      opacity: win.getOpacity(),
      enabled: nativeFocus ? win.isFocusable() : win.isEnabled(),
      visible: win.isVisible(),
      minimized: win.isMinimized(),
    });
    win.setOpacity(0);
    if (nativeFocus) win.setFocusable(false);
    else win.setEnabled(false);
    win.hide();
  };
  const restoreAuxiliary = (win: BrowserWindow) => {
    const saved = covered.get(win);
    if (!saved || win.isDestroyed()) return;
    covered.delete(win);
    if (nativeFocus) win.setFocusable(saved.enabled);
    else win.setEnabled(saved.enabled);
    win.setOpacity(saved.opacity);
    if (saved.minimized) win.minimize();
    else if (saved.visible) win.showInactive();
  };
  attach = (win) => {
    const prior = surfaces.get(win);
    if (prior && !prior.leaving()) return;
    prior?.dispose();
    const surface = mountLockCover(win, preload, gates, () =>
      surfaces.delete(win),
    );
    surfaces.set(win, surface);
    // During startup browser-window-created runs before the workspace is registered.
    restoreAuxiliary(win);
  };
  const watch = (win: BrowserWindow) => {
    if (browserLocked()) conceal(win);
    const suppress = () => {
      if (!browserLocked() || win.isDestroyed()) return;
      const saved = covered.get(win);
      if (!saved) return;
      saved.visible = true;
      win.hide();
      // macOS may finish ordering the window after 'show'. It stays transparent
      // and unfocusable until the native operation returns.
      setImmediate(() => {
        if (!win.isDestroyed() && covered.get(win) === saved) win.hide();
      });
    };
    win.on('show', suppress);
    win.on('focus', suppress);
    win.on('restore', suppress);
    win.on('closed', () => covered.delete(win));
  };
  const focusCover = () => {
    const focused = BrowserWindow.getFocusedWindow();
    if (focused) surfaces.get(focused)?.focus();
  };
  const observeInput = (contents: WebContents) => {
    const input = (event: Electron.Event, active = true) => {
      if (gates.has(contents)) return;
      if (active && automatic.tracking && !aiActingOn(contents))
        automatic.activity();
      if (browserLocked()) {
        event.preventDefault();
        focusCover();
      }
    };
    contents.on('before-input-event', (event) => input(event));
    // macOS also delivers mouseMove when another window moves under a
    // stationary pointer. Hover changes alone must not extend the deadline.
    contents.on('before-mouse-event', (event, mouse) => {
      if (!automatic.tracking && !browserLocked()) return;
      const { type, movementX, movementY } = mouse;
      input(
        event,
        type !== 'mouseEnter' &&
          type !== 'mouseLeave' &&
          (type !== 'mouseMove' || !!movementX || !!movementY),
      );
    });
    contents.on('focus', () => {
      if (browserLocked() && !gates.has(contents)) focusCover();
    });
  };
  const apply = (state: BrowserLockState) => {
    const wasLocked = browserLocked();
    setBrowserLockAccess(state.locked, state.allowAI);
    automatic.configure(state);
    if (state.locked) {
      if (!wasLocked) {
        previous = BrowserWindow.getFocusedWindow();
        BrowserWindow.getAllWindows().forEach(conceal);
        Menu.setApplicationMenu(
          Menu.buildFromTemplate([
            { label: 'Kudium', submenu: [{ role: 'quit' }] },
            {
              label: 'Edit',
              submenu: [{ role: 'paste' }, { role: 'selectAll' }],
            },
          ]),
        );
        // A revocation listener may belong to a closing window.
        try {
          revoke();
        } catch {
          /* Keep the lock screen usable. */
        }
      }
      for (const surface of surfaces.values()) surface.reset();
      focusCover();
    } else if (wasLocked) {
      for (const surface of surfaces.values()) surface.reveal();
      if (normalMenu) Menu.setApplicationMenu(normalMenu);
      for (const win of covered.keys()) restoreAuxiliary(win);
      if (
        previous &&
        !previous.isDestroyed() &&
        previous.isVisible() &&
        !workspaces.has(previous)
      )
        previous.focus();
      previous = null;
    }
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && settings(win.webContents))
        win.webContents.send('browser-lock-state', state);
    }
  };
  const lock = new BrowserLockService(
    path.join(app.getPath('userData'), 'browser-lock.json'),
    {
      available: () => {
        try {
          return (
            process.platform === 'darwin' &&
            systemPreferences.canPromptTouchID()
          );
        } catch {
          return false;
        }
      },
      prompt: () => systemPreferences.promptTouchID('unlock Kudium'),
    },
    apply,
  );
  service = lock;
  ipcMain.handle('browser-lock', async (event, request: BrowserLockRequest) => {
    const { sender, senderFrame } = event;
    const live = () =>
      !sender.isDestroyed() &&
      !!senderFrame &&
      senderFrame === sender.mainFrame &&
      (browserLocked()
        ? gates.has(sender) &&
          ['status', 'touch', 'unlock'].includes(request?.action)
        : settings(sender) &&
          ['status', 'save', 'disable', 'lock'].includes(request?.action));
    if (!live()) throw new Error('Untrusted browser lock request.');
    if (
      automatic.awayFromComputer &&
      (request.action === 'touch' || request.action === 'unlock')
    )
      return { ...lock.state(), error: 'Unlock your computer first.' };
    try {
      return await lock.request(request, live);
    } catch (error) {
      return {
        ...lock.state(),
        error: (error as NodeJS.ErrnoException).code
          ? 'Could not save browser lock settings.'
          : (error as Error).message,
      };
    }
  });
  app.once('will-quit', () => automatic.dispose());
  app.on('web-contents-created', (_event, contents) => observeInput(contents));
  webContents.getAllWebContents().forEach(observeInput);
  app.on('browser-window-created', (_event, win) => watch(win));
  BrowserWindow.getAllWindows().forEach(watch);
  powerMonitor.on('suspend', () => automatic.depart('sleep'));
  powerMonitor.on('resume', () => automatic.returnFrom('sleep'));
  powerMonitor.on('lock-screen', () => automatic.depart('screen'));
  powerMonitor.on('unlock-screen', () => automatic.returnFrom('screen'));
  if (lock.state().locked) apply(lock.state());
}
