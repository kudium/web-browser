import {
  BrowserWindow,
  clipboard,
  ContextMenuParams,
  dialog,
  Menu,
  MenuItem,
  MenuItemConstructorOptions,
  WebContents,
} from 'electron';
import { nativeMenuLabels, openTargetLabel, openQuickTargetLabel } from '../browser/menuLabels';
import { getBrowserPreferences } from './preferences';
import { cleanLink } from '../utils/cleanLink';
import { passwordGenerationMenu } from './passwordGenerationMenu';
import {
  defaultSearchEngines,
  searchUrl,
  validateSearchEngines,
} from '../browser/searchEngines';

/** Keep form workflows together while allowing more providers to be added. */
export function fillFormMenu(
  loginActions: MenuItemConstructorOptions[],
  withAI: () => void,
  personalDataActions: MenuItemConstructorOptions[] = [],
): MenuItemConstructorOptions {
  return {
    label: 'Form',
    submenu: [
      { label: 'Fill with AI', click: withAI },
      ...personalDataActions,
      ...loginActions,
    ],
  };
}

export interface BrowserContextMenuOptions {
  openInNewGroup?: boolean;
  searchWithAI?: boolean;
  pageActions?: boolean;
  sharing?: boolean;
  /** Rechecked on selection, including nested and extension-provided actions. */
  isCurrent?: () => boolean;
  /** Bind native OS features to the requesting frame. Enabled by default. */
  useFrame?: boolean;
  readAloud?: (selection: string) => void;
  /** Browser-owned tab reference for connected external AI. Omitted in private views. */
  copyReference?: () => void;
  passwordGenerationAvailable?: () => boolean;
}

function guardContextActions(
  entries: (MenuItemConstructorOptions | MenuItem)[],
  isCurrent: () => boolean,
): (MenuItemConstructorOptions | MenuItem)[] {
  return entries.map((entry) => {
    const click = entry.click;
    const guarded = click
      ? (
          ...args: Parameters<NonNullable<MenuItemConstructorOptions['click']>>
        ) => {
          if (isCurrent()) Reflect.apply(click, entry, args);
        }
      : undefined;
    if (typeof MenuItem === 'function' && entry instanceof MenuItem) {
      // Extension entries are fresh native items from the shared menu registry.
      if (guarded) entry.click = guarded;
      if (entry.submenu) guardContextActions(entry.submenu.items, isCurrent);
      return entry;
    }
    const template = entry as MenuItemConstructorOptions;
    if (template.submenu && !Array.isArray(template.submenu))
      guardContextActions(template.submenu.items, isCurrent);
    return {
      ...template,
      ...(guarded && { click: guarded }),
      ...(Array.isArray(template.submenu) && {
        submenu: guardContextActions(
          template.submenu,
          isCurrent,
        ) as MenuItemConstructorOptions[],
      }),
    };
  });
}

/** Build native menus against the clicked web contents, including split panes. */
export function showBrowserContextMenu(
  window: BrowserWindow,
  contents: WebContents,
  params: ContextMenuParams,
  /** true opens a new group; 'quick' a quick tab. */
  openTab: (url: string, newSession?: boolean | 'quick') => void,
  extensions: (MenuItem | MenuItemConstructorOptions)[] = [],
  pictureInPicture: (() => void) | undefined = undefined,
  hookActions: MenuItemConstructorOptions[] = [],
  inspect: (() => void) | undefined = undefined,
  addSelection?: (kind: 'note' | 'today' | 'append', text: string) => void,
  appendKind?: 'note' | 'todo',
  options: BrowserContextMenuOptions = {},
) {
  // Never substitute the main frame for a removed or unrelated requesting frame.
  // Besides Writing Tools, macOS can add its own AutoFill submenu to this menu.
  let frame: ContextMenuParams['frame'];
  try {
    frame = params.frame;
    if (
      frame === null ||
      (frame &&
        (frame.isDestroyed() ||
          frame.detached ||
          frame.top !== contents.mainFrame))
    )
      return undefined;
  } catch {
    return undefined;
  }
  const items: (MenuItemConstructorOptions | MenuItem)[] = [];
  const group = (entries: (MenuItemConstructorOptions | MenuItem)[]) => {
    if (!entries.length) return;
    if (items.length) items.push({ type: 'separator' });
    items.push(...entries);
  };
  const canOpen = (url: string) => {
    try {
      return ['http:', 'https:'].includes(new URL(url).protocol);
    } catch {
      return false;
    }
  };
  const openingActions = (
    target: string,
    url: string,
  ): MenuItemConstructorOptions[] => [
    {
      label: openTargetLabel(target, false),
      enabled: canOpen(url),
      click: () => openTab(url),
    },
    ...(options.openInNewGroup === false
      ? []
      : [
          ...(target === 'link'
            ? [
                {
                  label: openQuickTargetLabel(target),
                  enabled: canOpen(url),
                  click: () => openTab(url, 'quick'),
                },
              ]
            : []),
          {
            label: openTargetLabel(target, true),
            enabled: canOpen(url),
            click: () => openTab(url, true),
          },
        ]),
  ];
  const openActions = [
    ...(params.linkURL ? openingActions('link', params.linkURL) : []),
    ...(['image', 'video', 'audio'].includes(params.mediaType) && params.srcURL
      ? openingActions(params.mediaType, params.srcURL)
      : []),
  ];
  if (openActions.length) {
    group([
      ...openActions,
      ...(options.openInNewGroup === false
        ? []
        : [
            {
              label: 'Creates a new tab with separate cookies and login state',
              enabled: false,
            },
          ]),
    ]);
  }
  if (params.linkURL) {
    group([
      {
        label: nativeMenuLabels.saveLinkAs,
        enabled: canOpen(params.linkURL),
        click: () => contents.downloadURL(params.linkURL),
      },
      {
        label: nativeMenuLabels.copyLinkAddress,
        click: () => clipboard.writeText(params.linkURL),
      },
      {
        label: 'Copy Clean Link',
        enabled: canOpen(params.linkURL),
        click: () => clipboard.writeText(cleanLink(params.linkURL)),
      },
    ]);
  }
  // All opening actions lead; keep form actions ahead of page and editing commands.
  const formActions = hookActions.filter((action) => action.label === 'Form');
  const translationActions = hookActions.filter(
    (action) =>
      action.label?.startsWith('Translate to ') ||
      action.label === 'Show original language',
  );
  const generation = passwordGenerationMenu(
    window,
    contents,
    params,
    () =>
      (options.isCurrent?.() ?? true) &&
      (options.passwordGenerationAvailable?.() ?? true),
  );
  group(
    formActions.length
      ? formActions.map((action) => ({
          ...action,
          submenu: [
            ...(Array.isArray(action.submenu) ? action.submenu : []),
            generation,
          ],
        }))
      : [{ label: 'Form', submenu: [generation] }],
  );
  const selection = params.selectionText.trim();
  if (options.readAloud && !params.isEditable && (selection || params.mediaType === 'none')) {
    items.push({ label: selection ? 'Read selection' : 'Read page', click: () => options.readAloud?.(selection) });
  }
  const link = canOpen(params.linkURL) ? params.linkURL : '';
  const selectedContent = selection
    ? selection + (link && !selection.includes(link) ? `\n${link}` : '')
    : link;
  if (!params.isEditable && selectedContent && addSelection) {
    const text = selectedContent;
    items.push({
      label: 'Add to',
      submenu: [
        {
          label: 'New note',
          enabled: text.length <= 30000,
          click: () => addSelection('note', text),
        },
        {
          label: 'Today’s to-do',
          enabled: text.length <= 30000,
          click: () => addSelection('today', text),
        },
        ...(appendKind
          ? [
              {
                label:
                  appendKind === 'todo'
                    ? 'Append to current to-do list'
                    : 'Append to current note',
                enabled: text.length <= 30000,
                click: () => addSelection('append', text),
              },
            ]
          : []),
      ],
    });
  }
  if (params.selectionText) {
    const preferences = getBrowserPreferences();
    const engines = validateSearchEngines(
      preferences.searchEngines || defaultSearchEngines,
    );
    const engine =
      engines.find((entry) => entry.id === preferences.searchEngine) ||
      engines[0];
    items.push(
      ...(process.platform === 'darwin'
        ? [
            {
              label: 'Look Up',
              click: () => contents.showDefinitionForSelection(),
            },
          ]
        : []),
      {
        label: 'Search With',
        submenu: [
          ...(options.searchWithAI === false
            ? []
            : [
                {
                  label: 'Kudium AI',
                  enabled: params.selectionText.trim().length <= 30000,
                  click: () => {
                    if (!window.isDestroyed())
                      window.webContents.send(
                        'browser-ai-selection',
                        params.selectionText.trim(),
                      );
                  },
                },
                { type: 'separator' as const },
              ]),
          ...[engine, ...engines.filter((entry) => entry.id !== engine.id)].map(
            (entry) => ({
              label: entry.name,
              click: () =>
                openTab(searchUrl(entry, params.selectionText.trim())),
            }),
          ),
        ],
      },
    );
  }
  if (params.mediaType === 'image' && params.srcURL) {
    group([
      {
        label: nativeMenuLabels.saveImageAs,
        click: () => contents.downloadURL(params.srcURL),
      },
      {
        label: nativeMenuLabels.copyImage,
        click: () => contents.copyImageAt(params.x, params.y),
      },
      {
        label: nativeMenuLabels.copyImageAddress,
        click: () => clipboard.writeText(params.srcURL),
      },
    ]);
  }
  if (
    params.mediaType === 'video' &&
    pictureInPicture &&
    (params.mediaFlags?.canShowPictureInPicture ||
      params.mediaFlags?.isShowingPictureInPicture)
  ) {
    group([
      {
        label: params.mediaFlags.isShowingPictureInPicture
          ? 'Exit Picture in Picture'
          : 'Picture in Picture',
        click: pictureInPicture,
      },
    ]);
  }
  if (params.isEditable) {
    const flags = params.editFlags;
    if (params.misspelledWord) {
      group([
        ...(params.dictionarySuggestions.length
          ? params.dictionarySuggestions.map((word) => ({
              label: word,
              click: () => contents.replaceMisspelling(word),
            }))
          : [{ label: 'No Spelling Suggestions', enabled: false }]),
        {
          label: nativeMenuLabels.addToDictionary,
          click: () =>
            contents.session.addWordToSpellCheckerDictionary(
              params.misspelledWord,
            ),
        },
      ]);
    }
    group([
      { label: 'Undo', enabled: flags.canUndo, click: () => contents.undo() },
      { label: 'Redo', enabled: flags.canRedo, click: () => contents.redo() },
    ]);
    group([
      { label: 'Cut', enabled: flags.canCut, click: () => contents.cut() },
      { label: 'Copy', enabled: flags.canCopy, click: () => contents.copy() },
      {
        label: 'Paste',
        enabled: flags.canPaste,
        click: () => contents.paste(),
      },
      {
        label: nativeMenuLabels.pasteAndMatchStyle,
        enabled: flags.canPaste,
        click: () => contents.pasteAndMatchStyle(),
      },
      {
        label: nativeMenuLabels.selectAll,
        enabled: flags.canSelectAll,
        click: () => contents.selectAll(),
      },
    ]);
  }

  if (
    !params.isEditable &&
    !params.selectionText &&
    !params.linkURL &&
    params.mediaType === 'none'
  ) {
    group([
      {
        label: 'Back',
        enabled: contents.navigationHistory.canGoBack(),
        click: () => contents.navigationHistory.goBack(),
      },
      {
        label: 'Forward',
        enabled: contents.navigationHistory.canGoForward(),
        click: () => contents.navigationHistory.goForward(),
      },
      { label: 'Reload', click: () => contents.reload() },
    ]);
  }
  const pageLink = {
    label: 'Page URL',
    enabled: canOpen(contents.getURL()),
    click: () => clipboard.writeText(cleanLink(contents.getURL())),
  };
  group([
    ...(!params.isEditable && params.selectionText
      ? [{ label: 'Copy', click: () => contents.copy() }]
      : []),
    ...(options.pageActions === false
      ? []
      : [
          {
            label: nativeMenuLabels.savePageAs,
            click: async () => {
              const result = await dialog.showSaveDialog(window, {
                defaultPath: `${
                  contents.getTitle().replace(/[<>:"/\\|?*]/g, '_') || 'Page'
                }.html`,
                filters: [{ name: 'Web Page, Complete', extensions: ['html'] }],
              });
              if (
                result.canceled ||
                !result.filePath ||
                contents.isDestroyed() ||
                options.isCurrent?.() === false
              )
                return;
              try {
                await contents.savePage(result.filePath, 'HTMLComplete');
              } catch {
                if (!window.isDestroyed())
                  dialog.showErrorBox(
                    'Unable to Save Page',
                    'The page could not be saved. Please try again.',
                  );
              }
            },
          },
          { label: nativeMenuLabels.print, click: () => contents.print() },
          {
            label: params.linkURL ? 'Copy Page Link' : 'Copy Link',
            ...(options.copyReference
              ? {
                  submenu: [
                    pageLink,
                    { label: 'Copy for AI', click: options.copyReference },
                  ],
                }
              : { enabled: pageLink.enabled, click: pageLink.click }),
          },
        ]),
    ...translationActions,
  ]);
  items.push(
    ...hookActions.filter(
      (action) =>
        !formActions.includes(action) && !translationActions.includes(action),
    ),
    ...extensions,
  );
  group([
    {
      label: nativeMenuLabels.inspect,
      click: () =>
        inspect ? inspect() : contents.inspectElement(params.x, params.y),
    },
  ]);
  if (process.platform === 'darwin' && options.sharing !== false) {
    items.push(
      ...(params.selectionText
        ? [
            {
              label: 'Speech',
              submenu: [
                { role: 'startSpeaking' as const },
                { role: 'stopSpeaking' as const },
              ],
            },
          ]
        : []),
      {
        role: 'shareMenu',
        sharingItem: {
          texts: params.selectionText ? [params.selectionText] : undefined,
          urls: params.selectionText
            ? undefined
            : [params.linkURL || contents.getURL()],
        },
      },
      { role: 'services' },
    );
  }
  contents.focus();
  const menu = Menu.buildFromTemplate(
    options.isCurrent ? guardContextActions(items, options.isCurrent) : items,
  );
  menu.popup({
    window,
    ...(options.useFrame !== false && frame && { frame }),
  });
  return menu;
}
