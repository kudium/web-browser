import { EventEmitter } from 'events';
import type { BrowserWindow } from 'electron';
import { panelGripLeft, trackNativePanelDrag } from '../main/nativePanelDrag';

const grip = panelGripLeft(320) + 13;

function fixture() {
  const send = jest.fn();
  const owner = {
    isMinimized: () => false,
    isVisible: () => true,
    isDestroyed: () => false,
    getContentBounds: () => ({ x: -900, y: 60 }),
    webContents: { isDestroyed: () => false, send, getZoomFactor: () => 2 },
  };
  const child = Object.assign(new EventEmitter(), {
    id: 42,
    webContents: new EventEmitter(),
    getContentBounds: () => ({ x: 20, y: 120, width: 320, height: 400 }),
  });
  const panel = { id: 'one', kind: 'extension' as const, key: 'profile-one' };
  trackNativePanelDrag(
    owner as unknown as BrowserWindow,
    child as unknown as BrowserWindow,
    panel,
  );
  const mouse = (type: string, x: number, y = 20, button = 'left') =>
    child.webContents.emit('before-mouse-event', {}, { type, x, y, button });
  return { send, mouse, child, panel };
}

it('keeps the Dock back link, extension content and small pointer movements out of the drag', () => {
  const { send, mouse } = fixture();
  mouse('mouseDown', grip);
  mouse('mouseMove', grip + 4);
  mouse('mouseUp', grip + 4);
  for (const [x, y, button] of [
    [grip + 30, 18, 'left'],
    [160, 18, 'left'],
    [grip, 37, 'left'],
    [grip, 18, 'right'],
  ] as const) {
    mouse('mouseDown', x, y, button);
    mouse('mouseMove', -480);
    mouse('mouseUp', -480);
  }
  expect(send).not.toHaveBeenCalled();
});

it('uses the owner content origin and zoom, and never targets through the floating window', () => {
  const { send, mouse, panel } = fixture();
  mouse('mouseDown', grip);
  mouse('mouseMove', 94);
  mouse('mouseMove', 108);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenLastCalledWith('browser-sidebar-panel-drag', {
    panel,
    windowId: 42,
    phase: 'move',
    point: undefined,
  });
  mouse('mouseUp', -500, 120);
  expect(send).toHaveBeenLastCalledWith('browser-sidebar-panel-drag', {
    panel,
    windowId: 42,
    phase: 'drop',
    point: { x: 210, y: 90 },
  });
});

it.each(['blur', 'closed', 'Escape'])(
  'cancels native return on %s and ignores a late release',
  (reason) => {
    const { send, mouse, child } = fixture();
    mouse('mouseDown', grip);
    mouse('mouseMove', -470);
    if (reason === 'Escape')
      child.webContents.emit(
        'before-input-event',
        { preventDefault: jest.fn() },
        { type: 'keyDown', key: 'Escape' },
      );
    else child.emit(reason);
    mouse('mouseUp', -470);
    expect(send.mock.calls.map(([, drag]) => drag.phase)).toEqual([
      'move',
      'cancel',
    ]);
  },
);
