import { shell, type BrowserWindow, type WebContents } from 'electron';
import { externalAppProtocol } from '../browser/websitePermissions';
import { websitePermissionHandler } from './websitePermissions';
import { showBrowserDialog } from './dialogs';

const pending = new WeakMap<WebContents, Set<string>>();

/** Intercept external navigation without replacing the website or creating a tab. */
export function handleExternalAppLink(
  contents: WebContents,
  window: BrowserWindow,
  profile: string,
  target: string,
  isMainFrame = true,
) {
  const protocol = externalAppProtocol(target);
  if (!protocol) return false;
  if (!isMainFrame || contents.isDestroyed() || window.isDestroyed()) return true;
  const source = contents.getURL();
  // App-launch requests must originate from a website, never local browser UI.
  if (!/^https?:\/\//i.test(source)) return true;
  let requests = pending.get(contents);
  if (!requests) { requests = new Set(); pending.set(contents, requests); }
  if (requests.has(target) || requests.size >= 16) return true;
  requests.add(target);
  void (async () => {
    try {
      const allowed = await new Promise<boolean>((resolve) => {
        void Promise.resolve(websitePermissionHandler(window, profile)(contents, 'openExternal', resolve,
          { requestingUrl: source, externalURL: target, isMainFrame: true } as any)).catch(() => resolve(false));
      });
      if (!allowed || contents.isDestroyed() || window.isDestroyed() || contents.getURL() !== source) return;
      try {
        await shell.openExternal(target);
      } catch {
        if (!contents.isDestroyed() && !window.isDestroyed() && contents.getURL() === source)
          await showBrowserDialog(window, {
            message: 'Could not open the app',
            detail: `Make sure an app that handles ${protocol} links is installed, or continue using this website in the browser.`,
            buttons: ['OK'], defaultId: 0, cancelId: 0,
          });
      }
    } catch { /* A cancelled or closed review must not launch an app. */ }
    finally {
      requests.delete(target);
      if (!requests.size && pending.get(contents) === requests) pending.delete(contents);
    }
  })();
  return true;
}
