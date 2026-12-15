import { EventEmitter } from 'events';
import {
  NativeShortcutHints,
  validateShortcutHints,
} from '../main/nativeShortcutHints';
import { BrowserWindow } from 'electron';

jest.mock('../main/windowLifecycle', () => ({ onWindowClosed: jest.fn() }));
jest.mock('electron', () => ({ BrowserWindow: jest.fn() }));
const hint = {
  label: '⌥D',
  x: 10,
  y: 30,
  width: 24,
  height: 17,
  dark: false,
  disabled: false,
};
function setup() {
  let resolveReady: () => void;
  let resolveDraw: () => void;
  const owner = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    isFocused: () => true,
    getContentBounds: () => ({ x: 20, y: 20, width: 900, height: 600 }),
    webContents: Object.assign(new EventEmitter(), { getZoomFactor: () => 1 }),
  });
  const overlay = {
    hide: jest.fn(),
    isDestroyed: () => false,
    setIgnoreMouseEvents: jest.fn(),
    setBounds: jest.fn(),
    showInactive: jest.fn(),
    destroy: jest.fn(),
    loadURL: jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveReady = resolve;
        }),
    ),
    webContents: Object.assign(new EventEmitter(), {
      setWindowOpenHandler: jest.fn(),
      setZoomFactor: jest.fn(),
      executeJavaScript: jest.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveDraw = resolve;
          }),
      ),
    }),
  };
  (BrowserWindow as unknown as jest.Mock).mockImplementation(() => overlay);
  return {
    owner,
    overlay,
    ready: () => resolveReady(),
    draw: () => resolveDraw(),
    controller: new NativeShortcutHints(owner as any),
  };
}
beforeEach(() => jest.clearAllMocks());
it('validates bounded geometry and labels before opening an overlay', () => {
  expect(() => validateShortcutHints([hint])).not.toThrow();
  for (const value of [
    {},
    Array(257).fill(hint),
    [{ ...hint, label: 'x'.repeat(33) }],
    [{ ...hint, x: NaN }],
    [{ ...hint, y: -1 }],
    [{ ...hint, width: 0 }],
    [{ ...hint, dark: 'yes' }],
  ])
    expect(() => validateShortcutHints(value)).toThrow(
      'Invalid shortcut hints',
    );
});
it('reuses one sandboxed mouse-transparent window and cancels stale drawing after release', async () => {
  const { controller, overlay, ready, draw, owner } = setup();
  const first = controller.update([hint]);
  expect(BrowserWindow).toHaveBeenCalledTimes(1);
  expect(
    (BrowserWindow as unknown as jest.Mock).mock.calls[0][0],
  ).toMatchObject({
    focusable: false,
    webPreferences: {
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  expect(overlay.setIgnoreMouseEvents).toHaveBeenCalledWith(true, {
    forward: true,
  });
  ready();
  await Promise.resolve();
  await Promise.resolve();
  draw();
  expect(await first).toBe(true);
  expect(overlay.showInactive).toHaveBeenCalledTimes(1);
  const next = controller.update([{ ...hint, disabled: true }]);
  await Promise.resolve();
  await Promise.resolve();
  await controller.update([]);
  draw();
  expect(await next).toBe(false);
  expect(overlay.showInactive).toHaveBeenCalledTimes(1);
  expect(BrowserWindow).toHaveBeenCalledTimes(1);
  const pending = controller.update([hint]);
  await Promise.resolve();
  await Promise.resolve();
  owner.emit('blur');
  draw();
  expect(await pending).toBe(false);
  expect(overlay.showInactive).toHaveBeenCalledTimes(1);
});
it('cancels the first reveal while its window is still loading', async () => {
  const { controller, overlay, ready } = setup();
  const pending = controller.update([hint]);
  await controller.update([]);
  ready();
  expect(await pending).toBe(false);
  expect(overlay.webContents.executeJavaScript).not.toHaveBeenCalled();
  expect(overlay.showInactive).not.toHaveBeenCalled();
});

it('ignores a disposed render frame after the owner cancels the draw', async () => {
  const { controller, overlay, ready } = setup();
  let rejectDraw: (error: Error) => void;
  overlay.webContents.executeJavaScript.mockImplementationOnce(
    () =>
      new Promise<void>((_resolve, reject) => {
        rejectDraw = reject;
      }),
  );
  const pending = controller.update([hint]);
  ready();
  await Promise.resolve();
  await Promise.resolve();
  await controller.update([]);
  rejectDraw!(
    new Error('Render frame was disposed before the request completed'),
  );
  expect(await pending).toBe(false);
  expect(overlay.showInactive).not.toHaveBeenCalled();
});
