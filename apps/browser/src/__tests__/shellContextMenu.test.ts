/** @jest-environment node */
import { shell, clipboard, Menu, BrowserWindow } from 'electron';
import {
  shellContextMenu,
  attachPanelContextMenu,
} from '../main/shellContextMenu';
import { protectWindowNavigation } from '../main/windowNavigation';

const mockPanelWindow = {
  isDestroyed: () => false,
  webContents: { send: jest.fn() },
};

jest.mock('electron', () => ({
  app: { isPackaged: true },
  Menu: {
    buildFromTemplate: jest.fn(() => ({
      popup: jest.fn(),
      closePopup: jest.fn(),
    })),
  },
  BrowserWindow: {
    fromWebContents: jest.fn(() => mockPanelWindow),
  },
  shell: { openExternal: jest.fn().mockResolvedValue(undefined) },
  clipboard: { writeText: jest.fn() },
}));
jest.mock('../main/preferences', () => ({ getBrowserPreferences: () => ({}) }));
const contents: any = {
  removeListener: jest.fn(),
  replaceMisspelling: jest.fn(),
  copyImageAt: jest.fn(),
  inspectElement: jest.fn(),
};
const params: any = {
  x: 12,
  y: 34,
  isEditable: false,
  selectionText: '',
  linkURL: '',
  mediaType: 'none',
  editFlags: {
    canUndo: false,
    canRedo: false,
    canCut: true,
    canCopy: true,
    canPaste: true,
    canSelectAll: true,
  },
  dictionarySuggestions: [],
};
it('offers native edit actions and capability flags for a clicked input in production', () => {
  const items = shellContextMenu(
    contents,
    { ...params, isEditable: true },
    false,
  );
  expect(items.filter((item) => item.role).map((item) => item.role)).toEqual([
    'undo',
    'redo',
    'cut',
    'copy',
    'paste',
    'selectAll',
  ]);
  expect(items[0].enabled).toBe(false);
  expect(items.some((item) => item.label === 'Inspect Element')).toBe(false);
});
it('shows selected-text and image actions without unrelated page commands', () => {
  expect(
    shellContextMenu(
      contents,
      { ...params, selectionText: 'Selected' },
      false,
    ).map((item) => item.role),
  ).toEqual(['copy', 'selectAll']);
  const menu = shellContextMenu(
    contents,
    { ...params, mediaType: 'image' },
    false,
  );
  (menu[0].click as any)();
  expect(contents.copyImageAt).toHaveBeenCalledWith(12, 34);
  expect(shellContextMenu(contents, params, false)).toEqual([]);
});
it('allows safe links and rejects script/local protocols; inspection remains development-only', () => {
  const openInGroup = jest.fn().mockResolvedValue(undefined);
  // Register the clicked contents with the same navigation owner.
  Object.assign(contents, { on: jest.fn(), setWindowOpenHandler: jest.fn() });
  protectWindowNavigation(contents, 'file:///app/index.html', openInGroup);
  const menu = shellContextMenu(
    contents,
    { ...params, linkURL: 'https://example.com/page' },
    true,
  );
  (menu.find((item) => item.label === 'Open link')!.click as any)();
  (menu.find((item) => item.label === 'Copy link')!.click as any)();
  expect(openInGroup).toHaveBeenCalledWith('https://example.com/page');
  expect(shell.openExternal).not.toHaveBeenCalled();
  expect(clipboard.writeText).toHaveBeenCalledWith('https://example.com/page');
  (menu.at(-1)!.click as any)();
  expect(contents.inspectElement).toHaveBeenCalledWith(12, 34);
  // Unsafe scheme fixture verifies that links cannot execute code.
  // eslint-disable-next-line no-script-url
  ['javascript:alert(1)', 'file:///tmp/private'].forEach((linkURL) =>
    expect(shellContextMenu(contents, { ...params, linkURL }, false)).toEqual(
      [],
    ),
  );
});

it('uses the panel content and rechecks access for link actions', () => {
  let listener: any;
  const panel: any = {
    ...contents,
    mainFrame: {},
    on: (_event: string, callback: any) => {
      if (_event === 'context-menu') listener = callback;
    },
    once: jest.fn(),
    isDestroyed: () => false,
    getURL: () => 'chrome-extension://fixture/panel.html',
    focus: jest.fn(),
    navigationHistory: { canGoBack: () => false, canGoForward: () => false },
  };
  let allowed = true;
  const open = jest.fn();
  const output = jest.fn(() => [{ label: 'Copy JSON' }]);
  attachPanelContextMenu(
    panel,
    open,
    () => allowed,
    (params) => (params.isEditable ? [] : output()),
  );
  listener({}, { ...params, linkURL: 'https://example.com' });
  const menu = (Menu.buildFromTemplate as jest.Mock).mock.calls.at(-1)[0];
  expect(menu.some((item: any) => item.label === 'Copy JSON')).toBe(true);
  allowed = false;
  menu.find((item: any) => item.label === 'Open Link in New Tab').click();
  expect(open).not.toHaveBeenCalled();
  const calls = (Menu.buildFromTemplate as jest.Mock).mock.calls.length;
  listener({}, params);
  expect(Menu.buildFromTemplate).toHaveBeenCalledTimes(calls);
  allowed = true;
  output.mockClear();
  listener({}, { ...params, isEditable: true });
  expect(output).not.toHaveBeenCalled();
  expect(
    (Menu.buildFromTemplate as jest.Mock).mock.calls
      .at(-1)[0]
      .some((item: any) => item.label === 'Paste'),
  ).toBe(true);
});

it('targets panel page actions and invalidates nested actions on same-URL navigation or closure', () => {
  const handlers = new Map<string, any>();
  let available = true;
  const panel: any = {
    ...contents,
    mainFrame: {},
    on: (event: string, callback: any) => {
      const previous = handlers.get(event);
      handlers.set(event, (...args: any[]) => {
        previous?.(...args);
        callback(...args);
      });
    },
    once: (event: string, callback: any) => handlers.set(event, callback),
    isDestroyed: () => false,
    getURL: () => 'https://example.com/panel',
    focus: jest.fn(),
    reload: jest.fn(),
    copy: jest.fn(),
    paste: jest.fn(),
    navigationHistory: {
      canGoBack: () => false,
      canGoForward: () => true,
      goForward: jest.fn(),
    },
  };
  const open = jest.fn();
  const output = jest.fn();
  const before = (Menu.buildFromTemplate as jest.Mock).mock.calls.length;
  attachPanelContextMenu(
    panel,
    open,
    () => available,
    () => [
      {
        label: 'Extension action',
        submenu: [{ label: 'Nested action', click: output }],
      },
    ],
  );
  expect(Menu.buildFromTemplate).toHaveBeenCalledTimes(before);
  handlers.get('context-menu')({}, params);
  const items = (Menu.buildFromTemplate as jest.Mock).mock.calls.at(-1)[0];
  expect(items.map((item: any) => item.label)).toEqual(
    expect.arrayContaining([
      'Reload',
      'Forward',
      'Save Page As…',
      'Print…',
      'Inspect',
    ]),
  );
  items.find((item: any) => item.label === 'Reload').click();
  expect(panel.reload).toHaveBeenCalledTimes(1);
  expect(Menu.buildFromTemplate).toHaveBeenCalledTimes(before + 1);
  handlers.get('did-start-navigation')();
  items
    .find((item: any) => item.label === 'Extension action')
    .submenu[0].click();
  expect(output).not.toHaveBeenCalled();
  handlers.get('context-menu')({}, { ...params, isEditable: true });
  const edit = (Menu.buildFromTemplate as jest.Mock).mock.calls.at(-1)[0];
  edit.find((item: any) => item.label === 'Paste').click();
  expect(panel.paste).toHaveBeenCalledTimes(1);
  available = false;
  edit.find((item: any) => item.label === 'Paste').click();
  expect(panel.paste).toHaveBeenCalledTimes(1);
  expect(BrowserWindow.fromWebContents as jest.Mock).toHaveBeenLastCalledWith(
    panel,
  );
  available = true;
  (BrowserWindow.fromWebContents as jest.Mock).mockReturnValue({
    isDestroyed: () => false,
  });
  edit.find((item: any) => item.label === 'Paste').click();
  expect(panel.paste).toHaveBeenCalledTimes(1);
  (BrowserWindow.fromWebContents as jest.Mock).mockReturnValue(mockPanelWindow);
});

it('keeps privileged panel documents out of page export, AI and system sharing', () => {
  let listener: any;
  const panel: any = {
    ...contents,
    mainFrame: {},
    on: (event: string, callback: any) => {
      if (event === 'context-menu') listener = callback;
    },
    once: jest.fn(),
    isDestroyed: () => false,
    getURL: () => 'chrome-extension://fixture/vault.html',
    focus: jest.fn(),
  };
  attachPanelContextMenu(panel, jest.fn(), () => true);
  listener({}, { ...params, selectionText: 'Selected vault text' });
  const menu = (Menu.buildFromTemplate as jest.Mock).mock.calls.at(-1)[0];
  expect(
    menu.some(
      (item: any) =>
        item.label === 'Save Page As…' ||
        item.label === 'Print…' ||
        item.role === 'shareMenu',
    ),
  ).toBe(false);
  expect(
    menu
      .find((item: any) => item.label === 'Form')
      .submenu.map((item: any) => item.label),
  ).toEqual(['Generate password']);
  expect(
    menu
      .find((item: any) => item.label === 'Search With')
      .submenu.some((item: any) => item.label === 'Kudium AI'),
  ).toBe(false);
});
