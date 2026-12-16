import type { BrowserWindow, Input, WebContents } from 'electron';
import { matchShortcut } from '../browser/shortcuts';
import { getBrowserPreferences } from './preferences';
import { captureTabShortcuts } from './tabShortcutCapture';

/** Keep the held tab switcher working while focus is in a panel or inspector. */
export function registerTabNavigationKeys(contents: WebContents, host: () => BrowserWindow | undefined) {
  const stopCapture = captureTabShortcuts(contents);
  let held = false;
  const send = (action: 'next' | 'previous' | 'commit' | 'cancel') => {
    const window = host();
    if (window && !window.isDestroyed()) window.webContents.send('browser-shortcut', `tab-switcher-${action}`);
  };
  const listener = (_event: unknown, input: Input) => {
    if (input.type === 'keyUp' && (input.key === 'Control' || /^Control(Left|Right)$/.test(input.code))) {
      if (held) { held = false; contents.setIgnoreMenuShortcuts(false); send('commit'); }
      return;
    }
    if (input.type !== 'keyDown') return;
    if (held && input.key === 'Escape') { held = false; contents.setIgnoreMenuShortcuts(false); send('cancel'); return; }
    if (!input.control || input.meta || input.alt) return;
    const action = matchShortcut(input, getBrowserPreferences().shortcuts, process.platform === 'darwin');
    if (action !== 'next-tab' && action !== 'previous-tab') return;
    held = true;
    // As for websites: never prevent the key here, or its release can be lost.
    contents.setIgnoreMenuShortcuts(true);
    send(action === 'next-tab' ? 'next' : 'previous');
  };
  // The chooser moves focus to the window, which then owns the key release.
  const blur = () => { held = false; if (!contents.isDestroyed()) contents.setIgnoreMenuShortcuts(false); };
  contents.on('before-input-event', listener);
  contents.on('blur', blur);
  contents.once('destroyed', stopCapture);
}
