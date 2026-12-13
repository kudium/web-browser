import { EventEmitter } from 'events';
import {
  BrowserWindow,
  Menu,
  type WebContents,
  type WebFrameMain,
} from 'electron';
import {
  nativeAutofillTargetAtPoint,
  openNativeAutofillMenu,
} from '../main/nativeAutofillMenu';

jest.mock('electron', () => ({
  BrowserWindow: { fromWebContents: jest.fn() },
  Menu: { buildFromTemplate: jest.fn() },
}));

let window: any, contents: any, frame: any, menu: any;
beforeEach(() => {
  jest.clearAllMocks();
  window = Object.assign(new EventEmitter(), { isDestroyed: () => false });
  frame = { isDestroyed: () => false, detached: false };
  contents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    getURL: () => 'https://example.test/login',
    isFocused: () => true,
    mainFrame: frame,
    executeJavaScriptInIsolatedWorld: jest.fn().mockResolvedValue(true),
  });
  menu = Object.assign(new EventEmitter(), {
    popup: jest.fn(),
    closePopup: jest.fn(),
  });
  (BrowserWindow.fromWebContents as jest.Mock).mockReturnValue(window);
  (Menu.buildFromTemplate as jest.Mock).mockReturnValue(menu);
});
afterEach(() => {
  jest.useRealTimers();
  document.body.innerHTML = '';
});
const open = (point = { x: 24.2, y: 32.7 }, available = () => true) =>
  openNativeAutofillMenu(
    contents as WebContents,
    frame as WebFrameMain,
    point,
    available,
  );

it('opens only the system menu against the validated original page and cleans up after dismissal', async () => {
  await expect(open()).resolves.toBe(true);
  expect(Menu.buildFromTemplate).toHaveBeenCalledWith([]);
  expect(menu.popup).toHaveBeenCalledWith(
    expect.objectContaining({ window, frame, x: 24, y: 33 }),
  );
  expect(contents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledTimes(1);
  expect(contents.listenerCount('did-start-navigation')).toBe(1);
  menu.emit('menu-will-close');
  expect(contents.listenerCount('did-start-navigation')).toBe(0);
  expect(contents.listenerCount('destroyed')).toBe(0);
  expect(window.listenerCount('closed')).toBe(0);
});

it.each(['navigation', 'scope', 'focus', 'frame'])(
  'rejects %s changes during the bounded probe',
  async (state) => {
    let done!: (result: boolean) => void;
    let available = true;
    contents.executeJavaScriptInIsolatedWorld.mockImplementation(
      () =>
        new Promise((resolve) => {
          done = resolve;
        }),
    );
    const result = open(undefined, () => available);
    if (state === 'navigation') contents.getURL = () => 'https://other.test';
    if (state === 'scope') available = false;
    if (state === 'focus') contents.isFocused = () => false;
    if (state === 'frame') frame.detached = true;
    done(true);
    await expect(result).resolves.toBe(false);
    expect(Menu.buildFromTemplate).not.toHaveBeenCalled();
  },
);

it('times out after 60 ms and ignores a late renderer response', async () => {
  jest.useFakeTimers();
  let done!: (result: boolean) => void;
  contents.executeJavaScriptInIsolatedWorld.mockImplementation(
    () =>
      new Promise((resolve) => {
        done = resolve;
      }),
  );
  const result = open();
  jest.advanceTimersByTime(60);
  await expect(result).resolves.toBe(false);
  done(true);
  await Promise.resolve();
  expect(Menu.buildFromTemplate).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
});

it('never opens when the renderer reports a different field', async () => {
  contents.executeJavaScriptInIsolatedWorld.mockResolvedValue(false);
  await expect(open()).resolves.toBe(false);
  expect(menu.popup).not.toHaveBeenCalled();
});

it('does no renderer work for invalid coordinates or unavailable scope', async () => {
  await expect(open({ x: NaN, y: 0 })).resolves.toBe(false);
  await expect(open(undefined, () => false)).resolves.toBe(false);
  expect(contents.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled();
});

it('closes the native menu on navigation and removes listeners when presentation fails', async () => {
  await open();
  contents.emit('did-start-navigation');
  expect(menu.closePopup).toHaveBeenCalled();
  menu.emit('menu-will-close');
  menu.popup.mockImplementation(() => {
    throw new Error('Unavailable');
  });
  await expect(open()).resolves.toBe(false);
  expect(contents.listenerCount('did-start-navigation')).toBe(0);
});

it('validates the focused editable field at the point without returning its secret', () => {
  document.body.innerHTML =
    '<input type="password" value="fixture-secret"><input>';
  const [first, second] = Array.from(document.querySelectorAll('input'));
  first.getClientRects = () => [{}] as any;
  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true,
    value: () => first,
  });
  first.focus();
  expect(nativeAutofillTargetAtPoint(10, 10)).toBe(true);
  second.focus();
  expect(nativeAutofillTargetAtPoint(10, 10)).toBe(false);
  first.focus();
  first.readOnly = true;
  expect(nativeAutofillTargetAtPoint(10, 10)).toBe(false);
  expect(nativeAutofillTargetAtPoint(NaN, 10)).toBe(false);
});
