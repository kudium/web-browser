import type { WebContents } from 'electron';
import { shortcutCaptureScript } from './shortcutCaptureScript';
import {
  getBrowserPreferences,
  onBrowserPreferencesChanged,
} from './preferences';

// Consume tab navigation in the DOM rather than before-input-event. Chromium can
// suppress subsequent key-up events after a native key-down is prevented, which
// loses the Control release needed to commit a quick switch.
const world = 1060;
const remove = `if(window.kudiumTabShortcutCapture){window.removeEventListener('keydown',window.kudiumTabShortcutCapture,true);delete window.kudiumTabShortcutCapture}`;


export function captureTabShortcuts(contents: WebContents) {
  const install = () => {
    if (contents.isDestroyed()) return;
    const { shortcuts } = getBrowserPreferences();
    void contents
      .executeJavaScriptInIsolatedWorld(world, [
        {
          code: shortcutCaptureScript(shortcuts, process.platform === 'darwin'),
        },
      ])
      .catch(() => {});
  };
  contents.on('dom-ready', install);
  const stopPreferences = onBrowserPreferencesChanged(install);
  if (contents.getURL()) install();
  return () => {
    contents.removeListener('dom-ready', install);
    stopPreferences();
    if (!contents.isDestroyed())
      void contents
        .executeJavaScriptInIsolatedWorld(world, [{ code: remove }])
        .catch(() => {});
  };
}
