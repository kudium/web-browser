jest.mock('../main/runtimePreloads', () => ({ runtimePreload: () => '/test/preload.cjs' }));
jest.mock('fs', () => ({ writeFileSync: jest.fn() }));
jest.mock('../main/hookTheme', () => ({
  getHookTheme: () => ({ frame: '#243b38' }),
}));
jest.mock('../main/appTheme', () => ({ onAppThemeChanged: () => () => {} }));
jest.mock('electron', () => {
  const { EventEmitter } = require('events');
  class Window extends EventEmitter {
    visible = false;
    focused = true;
    destroyed = false;
    bounds = { x: 0, y: 0, width: 800, height: 900 };
    webContents = Object.assign(new EventEmitter(), {
      mainFrame: {},
      isDestroyed: () => this.destroyed,
      send: jest.fn(),
      setWebRTCIPHandlingPolicy: jest.fn(),
      setWindowOpenHandler: jest.fn(),
      loadURL: jest.fn(async () => {}),
    });
    isDestroyed() {
      return this.destroyed;
    }
    isVisible() {
      return this.visible;
    }
    isFocused() {
      return this.focused;
    }
    isMinimized() {
      return false;
    }
    getContentBounds() {
      return this.bounds;
    }
    getBounds() {
      return this.bounds;
    }
    setBounds(b: any) {
      this.bounds = b;
    }
    setIgnoreMouseEvents() {}
    showInactive() {
      this.visible = true;
    }
    hide() {
      this.visible = false;
    }
    destroy() {
      this.destroyed = true;
      this.visible = false;
      this.emit('closed');
    }
  }
  const BrowserWindow = jest.fn(() => new Window());
  const ipcMain = new EventEmitter();
  const isolated = {
    setPermissionCheckHandler: jest.fn(),
    setPermissionRequestHandler: jest.fn(),
    on: jest.fn(),
    webRequest: { onBeforeRequest: jest.fn() },
    setProxy: jest.fn(async () => {}),
  };
  return {
    BrowserWindow,
    ipcMain,
    app: { getPath: () => '/tmp/kudium-test' },
    session: { fromPartition: () => isolated },
  };
});
import { BrowserWindow, ipcMain } from 'electron';
import {
  layoutNativeDecoration,
  removeNativeDecoration,
  setNativeSurfaceAttention,
} from '../main/hookNativeDecorations';
const input = {
  id: 'surface',
  target: 'space',
  layer: 'foreground',
  renderer: 'canvas',
  script: 'scene.restore()',
  surface: { type: 'space-content' },
  size: { width: 320, height: 768 },
} as const;
let serial = 0;
async function fixture() {
  const owner: any = new BrowserWindow();
  owner.visible = true;
  owner.id = ++serial;
  const key = 'fixture-' + serial;
  let allowed = true;
  layoutNativeDecoration(
    key,
    owner,
    input,
    '',
    { x: 8, y: 160, width: 300, height: 600 },
    () => allowed,
  );
  await Promise.resolve();
  await Promise.resolve();
  const child: any = (BrowserWindow as unknown as jest.Mock).mock.results.at(
    -1,
  )!.value;
  child.webContents.emit('did-finish-load');
  const layout = (bounds: unknown) =>
    layoutNativeDecoration(key, owner, input, '', bounds, () => allowed);
  return {
    owner,
    child,
    key,
    layout,
    revoke: () => {
      allowed = false;
    },
    restore: (sender = child.webContents, senderFrame = sender.mainFrame) =>
      ipcMain.emit('hook-scene-restore', { sender, senderFrame }),
    cleanup: () => {
      removeNativeDecoration(key);
      owner.destroy();
    },
  };
}
it('starts covered surfaces hidden, then restores only the sending authorized main-frame scene', async () => {
  const f = await fixture();
  expect(f.child.visible).toBe(false);
  setNativeSurfaceAttention(f.key, false);
  expect(f.child.visible).toBe(true);
  f.restore(f.owner.webContents);
  expect(f.child.visible).toBe(true);
  f.restore(f.child.webContents, {});
  expect(f.child.visible).toBe(true);
  f.restore();
  expect(f.child.visible).toBe(false);
  f.layout({ x: 8, y: 160, width: 310, height: 600 });
  expect(f.child.visible).toBe(false);
  setNativeSurfaceAttention(f.key, false);
  expect(f.child.visible).toBe(true);
  f.revoke();
  f.restore();
  expect(f.child.visible).toBe(true);
  f.layout(null);
  expect(f.child.destroyed).toBe(true);
  f.cleanup();
});
it('cannot resurrect invalid or closed layouts through a surface-attention resume', async () => {
  const f = await fixture();
  setNativeSurfaceAttention(f.key, false);
  expect(f.child.visible).toBe(true);
  f.layout(null);
  expect(f.child.visible).toBe(false);
  setNativeSurfaceAttention(f.key, false);
  expect(f.child.visible).toBe(false);
  f.layout({ x: 8, y: 160, width: 300, height: 600 });
  expect(f.child.visible).toBe(true);
  f.layout({ x: 0, y: 0, width: 5000, height: 900 });
  expect(f.child.visible).toBe(false);
  setNativeSurfaceAttention(f.key, false);
  expect(f.child.visible).toBe(false);
  f.cleanup();
  f.restore();
  expect(f.child.destroyed).toBe(true);
});
