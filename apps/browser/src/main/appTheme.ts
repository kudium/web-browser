import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { validAppTheme } from '../utils/appTheme';
import type { AppTheme } from '../utils/appTheme';
import { onGlobalHooksChanged } from './globalHooks';
import { ALL_GROUPS_HOOK_SCOPE } from '../browser/hookMarketplace';
import { safeWorkspaceAppearance } from '../browser/workspaceAppearance';
import { compileWorkspaceHook, applyWorkspaceHooks } from './workspaceAppearance';
const windows = new Map<
  BrowserWindow,
  {
    producer: boolean;
    source?: () => BrowserWindow | undefined;
    theme?: AppTheme;
  }
>();
const changes = new WeakMap<BrowserWindow, Set<() => void>>();
const readyThemes = new WeakMap<BrowserWindow, Promise<void>>();
const readyResolvers = new WeakMap<BrowserWindow, () => void>();
export function whenAppThemeReady(window: BrowserWindow) { return readyThemes.get(window) || Promise.resolve(); }
export function onAppThemeChanged(window: BrowserWindow, listener: () => void) {
  const listeners = changes.get(window) || new Set<() => void>();
  listeners.add(listener);
  changes.set(window, listeners);
  return () => { listeners.delete(listener); };
}
let registered = false;
/** Browser-owned surfaces use the same resolved theme as their host chrome. */
export function getAppTheme(window: BrowserWindow): AppTheme | undefined {
  return themeFor(window);
}
function themeFor(
  window: BrowserWindow,
  seen = new Set<BrowserWindow>()
): AppTheme | undefined {
  if (seen.has(window) || window.isDestroyed()) return undefined;
  seen.add(window);
  const binding = windows.get(window);
  if (binding?.producer) return binding.theme;
  const source = binding?.source?.();
  return source ? themeFor(source, seen) : undefined;
}
export function refreshAppThemes() {
  windows.forEach((_binding, window) => {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('app-theme-changed', themeFor(window));
      changes.get(window)?.forEach(listener => listener());
    }
  });
}
/** Only browser chrome produces a theme. Child windows inherit their owning browser's result. */
export function registerAppThemeWindow(
  window: BrowserWindow,
  options: { producer?: boolean; source?: () => BrowserWindow | undefined }
) {
  windows.set(window, {
    producer: options.producer === true,
    source: options.source,
  });
  if (options.producer) readyThemes.set(window, new Promise(resolve => { readyResolvers.set(window, resolve); }));
  window.once('closed', () => {
    readyResolvers.get(window)?.();
    readyResolvers.delete(window);
    windows.delete(window);
    refreshAppThemes();
  });
  if (registered) return;
  registered = true;
  onGlobalHooksChanged(scope => {
    if (scope !== ALL_GROUPS_HOOK_SCOPE) return;
    windows.forEach((binding, owner) => {
      if (binding.producer && !owner.isDestroyed() && !owner.webContents.isDestroyed()) applyWorkspaceHooks(owner, binding.theme?.appearance);
    });
    refreshAppThemes();
  });
  ipcMain.handle('app-theme', (event, input: unknown) => {
    const owner = [...windows.keys()].find(
      (candidate) =>
        !candidate.isDestroyed() && candidate.webContents === event.sender
    );
    if (!owner || event.senderFrame !== event.sender.mainFrame)
      throw new Error('Untrusted app theme request.');
    const request = input as { action?: string; theme?: unknown };
    if (request?.action === 'get') return themeFor(owner);
    if (
      request?.action !== 'publish' ||
      !windows.get(owner)?.producer ||
      !validAppTheme(request.theme)
    )
      throw new Error('Invalid app theme update.');
    const { spaceId, primary, frame, contrast, appearance } = request.theme;
    windows.get(owner)!.theme = { spaceId, primary, frame, contrast, ...(appearance ? { appearance: safeWorkspaceAppearance(appearance) } : {}) };
    applyWorkspaceHooks(owner, appearance);
    readyResolvers.get(owner)?.();
    readyResolvers.delete(owner);
    refreshAppThemes();
    return themeFor(owner);
  });
  ipcMain.handle('workspace-appearance-compile', (event, source: unknown) => {
    const owner = [...windows.keys()].find(candidate => !candidate.isDestroyed() && candidate.webContents === event.sender);
    if (!owner || event.senderFrame !== event.sender.mainFrame) throw new Error('Untrusted workspace hook request.');
    return compileWorkspaceHook(owner, source);
  });

}
