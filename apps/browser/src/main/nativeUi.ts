import {
  app,
  clipboard,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  MenuItemConstructorOptions,
  WebContents,
  IpcMainInvokeEvent,
} from 'electron';
import path from 'path';
import { formatLinks } from '../utils/folderActions';
import { onWindowClosed } from './windowLifecycle';
import { NativeTooltip, validateTooltip } from './nativeTooltip';
import { NativeShortcutHints, validateShortcutHints } from './nativeShortcutHints';
import type { NativeTooltipRequest } from '../browser/nativeUi';
import { parseNativeMenu } from './nativeMenu';
import { isAssistantPanelOf } from './windowNavigation';
import { showBrowserDialog } from './dialogs';
import { NativeMenuItem, NativePrompt, NativeChoicePrompt, NativeChoice } from '../browser/nativeUi';
import { loadLocalIcon } from './localImage';
import { copyForAI } from './copyForAI';

export function registerNativeUi(
  isTrusted: (contents: WebContents) => boolean,
  isWorkspace = isTrusted
) {
  const [macMajor, macMinor] = process.platform === 'darwin' && typeof process.getSystemVersion === 'function'
    ? process.getSystemVersion().split('.').map(Number)
    : [0, 0];
  const supportsSublabel = macMajor > 14 || (macMajor === 14 && macMinor >= 4);
  const pendingMenus = new Map<WebContents, () => void>();
  const pendingIcons = new WeakSet<WebContents>();
  const ownerOf = (event: IpcMainInvokeEvent, workspaceOnly = false) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (
      !owner ||
      owner.isDestroyed() ||
      event.senderFrame !== event.sender.mainFrame ||
      !isTrusted(event.sender)
    )
      throw new Error('Untrusted native UI request');
    if (workspaceOnly) {
      if (!isWorkspace(event.sender)) throw new Error('Untrusted workspace');
      return owner;
    }
    const focused = BrowserWindow.getFocusedWindow();
    return focused && isAssistantPanelOf(focused.webContents, event.sender)
      ? focused
      : owner;
  };
  const stillTrusted = (event: IpcMainInvokeEvent, owner: BrowserWindow) => {
    try {
      const requester = BrowserWindow.fromWebContents(event.sender);
      return (
        !!requester &&
        !requester.isDestroyed() &&
        !owner.isDestroyed() &&
        event.senderFrame === event.sender.mainFrame &&
        isTrusted(event.sender) &&
        (requester === owner ||
          isAssistantPanelOf(owner.webContents, event.sender))
      );
    } catch {
      return false;
    }
  };
  const watchRequest = (event: IpcMainInvokeEvent, owner: BrowserWindow) => {
    let live = true;
    const invalidate = () => {
      live = false;
    };
    const navigating = (
      _event: unknown,
      _url: string,
      inPage: boolean,
      mainFrame: boolean
    ) => {
      if (mainFrame && !inPage) invalidate();
    };
    const stopClosed = onWindowClosed(owner, invalidate);
    event.sender.once('destroyed', invalidate);
    event.sender.on('did-start-navigation', navigating);
    return {
      active: () => live && stillTrusted(event, owner),
      dispose: () => {
        stopClosed();
        event.sender.removeListener('destroyed', invalidate);
        event.sender.removeListener('did-start-navigation', navigating);
      },
    };
  };
  const tooltips = new WeakMap<BrowserWindow, NativeTooltip>();
  const shortcutHints = new WeakMap<BrowserWindow, NativeShortcutHints>();
  ipcMain.handle('browser-native-shortcut-hints', (event, hints: unknown) => {
    const owner = ownerOf(event);
    validateShortcutHints(hints);
    if (hints.length) tooltips.get(owner)?.hide();
    let overlay = shortcutHints.get(owner);
    if (!overlay && hints.length) {
      overlay = new NativeShortcutHints(owner);
      shortcutHints.set(owner, overlay);
    }
    return overlay?.update(hints) ?? false;
  });
  ipcMain.handle('browser-copy-links', (event, links: unknown, markdown = false) => {
    ownerOf(event, true);
    if (!Array.isArray(links) || !links.length || typeof markdown !== 'boolean' ||
        links.some(link => typeof link?.url !== 'string' || /[\r\n\0]/.test(link.url) ||
          !URL.canParse(link.url) || (link.title !== undefined && typeof link.title !== 'string')))
      throw new Error('Invalid links.');
    clipboard.writeText(formatLinks(links, markdown));
  });
  ipcMain.handle('browser-copy-for-ai', (event, reference: unknown) => {
    copyForAI(ownerOf(event, true), reference);
  });
  ipcMain.handle(
    'browser-native-tooltip',
    (event, request: NativeTooltipRequest) => {
      const owner = ownerOf(event);
      validateTooltip(request);
      let tooltip = tooltips.get(owner);
      if (!tooltip) {
        tooltip = new NativeTooltip(owner);
        tooltips.set(owner, tooltip);
      }
      return tooltip.update(request);
    }
  );
  ipcMain.handle('browser-native-menu', (event, items: unknown) => {
    const owner = ownerOf(event);
    return new Promise<string | null>((resolve) => {
      const entries = parseNativeMenu(items);
      let settled = false;
      let stopClosed: (() => void) | undefined;
      let cancel: () => void;
      let navigating: (
        _event: unknown,
        _url: string,
        inPage: boolean,
        mainFrame: boolean
      ) => void;
      const finish = (id: string | null) => {
        if (settled) return;
        settled = true;
        stopClosed?.();
        event.sender.removeListener('destroyed', cancel);
        event.sender.removeListener('did-start-navigation', navigating);
        if (pendingMenus.get(event.sender) === cancel)
          pendingMenus.delete(event.sender);
        resolve(stillTrusted(event, owner) ? id : null);
      };
      const compile = (parts: NativeMenuItem[]): MenuItemConstructorOptions[] =>
        parts.map((item) =>
          item.type === 'separator'
            ? { type: 'separator' }
            : {
                label: !supportsSublabel && item.sublabel
                  ? `${item.label} (${item.sublabel})`
                  : item.label,
                sublabel: supportsSublabel ? item.sublabel : undefined,
                type: item.type,
                checked: item.checked,
                role: item.role,
                enabled: item.enabled,
                submenu: item.submenu ? compile(item.submenu) : undefined,
                click: item.role
                  ? undefined
                  : () =>
                      finish(
                        item.enabled !== false && !item.submenu
                          ? item.id || null
                          : null
                      ),
              }
        );
      const menu = Menu.buildFromTemplate(compile(entries));
      cancel = () => {
        finish(null);
        if (!owner.isDestroyed()) {
          try {
            menu.closePopup(owner);
          } catch {
            /* Native menu may already be closing. */
          }
        }
      };
      navigating = (
        _event: unknown,
        _url: string,
        inPage: boolean,
        mainFrame: boolean
      ) => {
        if (mainFrame && !inPage) cancel();
      };
      pendingMenus.get(event.sender)?.();
      pendingMenus.set(event.sender, cancel);
      stopClosed = onWindowClosed(owner, cancel);
      event.sender.once('destroyed', cancel);
      event.sender.on('did-start-navigation', navigating);
      try {
        menu.popup({ window: owner, callback: () => finish(null) });
      } catch {
        cancel();
      }
    });
  });
  /** One guarded dialog for both plain confirmations and two-way choices. */
  const ask = async (
    event: IpcMainInvokeEvent,
    prompt: NativePrompt & Partial<NativeChoicePrompt>,
    choice: boolean
  ): Promise<NativeChoice> => {
    const owner = ownerOf(event);
    const labels = choice
      ? [prompt?.alternative, prompt?.confirm]
      : [prompt?.confirm];
    if (
      !prompt ||
      [prompt.message, prompt.detail, ...labels].some(
        (value) => typeof value !== 'string' || value.length > 1000
      )
    )
      throw new Error('Invalid prompt');
    const request = watchRequest(event, owner);
    try {
      const { response } = await showBrowserDialog(owner, {
        message: prompt.message,
        detail: prompt.detail,
        buttons: ['Cancel', ...(labels as string[])],
        ...(choice && { secondary: [1] }),
        defaultId: 0,
        cancelId: 0,
      });
      if (!request.active() || response === 0) return 'cancel';
      return response === labels.length ? 'confirm' : 'alternative';
    } finally {
      request.dispose();
    }
  };
  ipcMain.handle(
    'browser-native-confirm',
    async (event, prompt: NativePrompt) =>
      (await ask(event, prompt, false)) === 'confirm'
  );
  ipcMain.handle('browser-native-choice', (event, prompt: NativeChoicePrompt) =>
    ask(event, prompt, true)
  );
  ipcMain.handle('browser-emoji-picker', (event) => {
    ownerOf(event);
    if (process.platform === 'darwin') app.showEmojiPanel();
  });
  ipcMain.handle('browser-space-icon', async (event) => {
    const owner = ownerOf(event);
    if (pendingIcons.has(event.sender))
      throw new Error('An icon picker is already open.');
    pendingIcons.add(event.sender);
    const request = watchRequest(event, owner);
    try {
      const selected = await dialog.showOpenDialog(owner, {
        title: 'Choose an icon',
        properties: ['openFile'],
        filters: [
          { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'icns'] },
        ],
      });
      if (!request.active() || selected.canceled) return null;
      const filename = selected.filePaths[0];
      if (typeof filename !== 'string' || !path.isAbsolute(filename))
        throw new Error('Choose a valid image file.');
      const icon = await loadLocalIcon(filename, () => {
        if (!request.active()) throw new Error('Icon request expired.');
      });
      if (!request.active()) return null;
      if (icon.isEmpty()) throw new Error('This image could not be opened.');
      return icon.resize({ width: 32, height: 32 }).toDataURL();
    } finally {
      pendingIcons.delete(event.sender);
      request.dispose();
    }
  });
}
