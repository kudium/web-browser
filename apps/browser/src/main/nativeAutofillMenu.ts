import {
  BrowserWindow,
  Menu,
  type WebContents,
  type WebFrameMain,
} from 'electron';
import { release } from 'os';

/** System context-menu AutoFill is available on macOS Sonoma and later. */
export const nativeAutofillAvailable = () =>
  process.platform === 'darwin' && Number.parseInt(release(), 10) >= 23;

/** Isolated-world probe. Returns a flag only, never field or clipboard values. */
export function nativeAutofillTargetAtPoint(x: number, y: number): boolean {
  const field = document.activeElement;
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    (field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement) &&
    !field.disabled &&
    !field.readOnly &&
    field.isConnected &&
    !['hidden', 'file', 'checkbox', 'radio', 'submit', 'button'].includes(
      field.type,
    ) &&
    field.getClientRects().length > 0 &&
    document.elementFromPoint(x, y) === field
  );
}

/** Let macOS add its own AutoFill menu. No private selectors or credential access. */
export async function openNativeAutofillMenu(
  contents: WebContents,
  frame: WebFrameMain,
  point: { x: number; y: number },
  available: () => boolean,
): Promise<boolean> {
  if (
    !nativeAutofillAvailable() ||
    !point ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y)
  )
    return false;
  if (contents.isDestroyed()) return false;
  const window = BrowserWindow.fromWebContents(contents);
  const url = contents.getURL();
  const current = () =>
    !contents.isDestroyed() &&
    !frame.isDestroyed() &&
    !frame.detached &&
    frame === contents.mainFrame &&
    contents.getURL() === url &&
    !!window &&
    !window.isDestroyed() &&
    BrowserWindow.fromWebContents(contents) === window &&
    contents.isFocused() &&
    available();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!current()) return false;
    const target = await Promise.race([
      contents.executeJavaScriptInIsolatedWorld(999, [
        {
          code: `(${nativeAutofillTargetAtPoint.toString()})(${point.x},${point.y})`,
        },
      ]),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), 60);
      }),
    ]);
    if (target !== true || !current()) return false;
    // An empty Electron menu acquires only the system's AutoFill submenu.
    // The native field remains the responder and macOS handles authentication.
    const menu = Menu.buildFromTemplate([]);
    const close = () => menu.closePopup();
    const cleanup = () => {
      contents.removeListener('did-start-navigation', close);
      contents.removeListener('destroyed', close);
      window!.removeListener('closed', close);
    };
    contents.on('did-start-navigation', close);
    contents.once('destroyed', close);
    window!.once('closed', close);
    menu.once('menu-will-close', cleanup);
    try {
      menu.popup({
        window: window!,
        frame,
        x: Math.round(point.x),
        y: Math.round(point.y),
        callback: cleanup,
      });
    } catch (error) {
      cleanup();
      throw error;
    }
    return true;
  } catch {
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
