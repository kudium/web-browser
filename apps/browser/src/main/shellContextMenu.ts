import { app, BrowserWindow, clipboard, Menu } from 'electron';
import { showBrowserContextMenu } from './browserContextMenu';
import { openWindowLink } from './windowNavigation';
import type {
  ContextMenuParams,
  MenuItemConstructorOptions,
  WebContents,
  MenuItem,
} from 'electron';
import { nativeMenuLabels } from '../browser/menuLabels';

/**
 * Native edit actions target the clicked UI field, never a browser page behind
 * it.
 */
export function shellContextMenu(
  contents: WebContents,
  params: ContextMenuParams,
  inspect: boolean,
  openLink = (url: string) => openWindowLink(contents, url),
): MenuItemConstructorOptions[] {
  const items: MenuItemConstructorOptions[] = [];
  const group = (entries: MenuItemConstructorOptions[]) => {
    if (!entries.length) return;
    if (items.length) items.push({ type: 'separator' });
    items.push(...entries);
  };
  if (params.isEditable) {
    group(
      (params.dictionarySuggestions || []).slice(0, 5).map((word) => ({
        label: word,
        click: () => contents.replaceMisspelling(word),
      })),
    );
    group([
      { role: 'undo', enabled: params.editFlags.canUndo },
      { role: 'redo', enabled: params.editFlags.canRedo },
      { type: 'separator' },
      { role: 'cut', enabled: params.editFlags.canCut },
      { role: 'copy', enabled: params.editFlags.canCopy },
      { role: 'paste', enabled: params.editFlags.canPaste },
      { role: 'selectAll', enabled: params.editFlags.canSelectAll },
    ]);
  } else if (params.selectionText)
    group([{ role: 'copy' }, { role: 'selectAll' }]);
  if (/^(https?:|mailto:)/i.test(params.linkURL))
    group([
      {
        label: 'Open link',
        click: () => {
          openLink(params.linkURL);
        },
      },
      {
        label: 'Copy link',
        click: () => {
          clipboard.writeText(params.linkURL);
        },
      },
    ]);
  if (params.mediaType === 'image')
    group([
      {
        label: 'Copy image',
        click: () => contents.copyImageAt(params.x, params.y),
      },
    ]);
  if (inspect)
    group([
      {
        label: nativeMenuLabels.inspectElement,
        click: () => contents.inspectElement(params.x, params.y),
      },
    ]);
  return items;
}

/** Native web panels reuse the page menu; trusted app fields keep the shell menu. */
export function attachPanelContextMenu(
  contents: WebContents,
  openLink: (url: string) => void,
  available: () => boolean,
  outputItems: (
    params: ContextMenuParams,
  ) => Array<MenuItemConstructorOptions | MenuItem> = () => [],
) {
  let revision = 0;
  let menu: Menu | undefined;
  const invalidate = () => {
    revision += 1;
    menu?.closePopup();
    menu = undefined;
  };
  contents.on('did-start-navigation', invalidate);
  contents.once('destroyed', invalidate);
  contents.on('context-menu', (_event, params) => {
    invalidate();
    if (contents.isDestroyed() || !available()) return;
    const window = BrowserWindow.fromWebContents(contents);
    if (!window || window.isDestroyed()) return;
    const currentRevision = revision;
    const url = contents.getURL();
    const isCurrent = () =>
      revision === currentRevision &&
      !contents.isDestroyed() &&
      !window.isDestroyed() &&
      BrowserWindow.fromWebContents(contents) === window &&
      available() &&
      contents.getURL() === url;
    const webPage = /^https?:\/\//i.test(url);
    menu = showBrowserContextMenu(
      window,
      contents,
      params,
      openLink,
      outputItems(params),
      undefined,
      [],
      undefined,
      undefined,
      undefined,
      {
        // Opening stays in the provider's existing group/profile navigation path.
        openInNewGroup: false,
        searchWithAI: false,
        pageActions: webPage,
        sharing: false,
        isCurrent,
        useFrame: true,
      },
    );
  });
}
