import { BrowserWindow, ipcMain, WebContents } from 'electron';
import { dismissAppToast, showAppToast } from './appToast';
import { getBrowserPreferences, onBrowserPreferencesChanged, updateBrowserPreferences } from './preferences';

const id = 'favorites-layout';

/** Tell the user when Automatic switches Favorites, and let them keep the previous layout. */
export function registerFavoritesLayoutToast(isTrusted: (contents: WebContents) => boolean) {
  const automatic = () => getBrowserPreferences().favoritesLayout === 'auto';
  onBrowserPreferencesChanged(() => { if (!automatic()) dismissAppToast(id); });
  ipcMain.handle('browser-favorites-layout-switched', async (event, shown: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || owner.isDestroyed() || event.senderFrame !== event.sender.mainFrame || !isTrusted(event.sender))
      throw new Error('Untrusted layout request');
    if (shown !== 'icons' && shown !== 'list') throw new Error('Invalid Favorites layout');
    if (!automatic()) return;
    const list = shown === 'list';
    await showAppToast(owner, {
      id,
      title: list ? 'Favorites are now a list' : 'Favorites are now icons',
      message: list ? 'There’s room for names. Undo keeps icons.' : 'The sidebar is narrower. Undo keeps the list.',
      type: 'info',
      action: { label: 'Undo', run: () => {
        // A newer choice made while the toast was open wins.
        if (automatic()) updateBrowserPreferences({ favoritesLayout: list ? 'icons' : 'list' });
      } },
    });
  });
}
