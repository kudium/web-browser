/** @jest-environment node */
import { EventEmitter } from 'events';
import type { BrowserWindow, Display, Rectangle } from 'electron';
import { FullscreenPlacement } from '../main/fullscreenPlacement';

function display(id: number, x: number, y: number, width: number, height: number) {
  return { id, bounds: { x, y, width, height },
    workArea: { x, y: y + 25, width, height: height - 25 } } as Display;
}
const primary = display(1, 0, 0, 1600, 1000);
const left = display(2, -1440, 0, 1440, 900);
const above = display(3, 0, -720, 1080, 720);
const original = { x: -1340, y: 85, width: 980, height: 760 };
const wrong = { ...original, x: 100 };
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

function setup() {
  let displays = [primary, left, above];
  const win = Object.assign(new EventEmitter(), {
    frame: original, full: false,
    isDestroyed: () => false, isMinimized: () => false, isSimpleFullScreen: () => false,
    isFullScreen: () => win.full,
    getBounds: (): Rectangle => win.frame,
    setBounds: jest.fn(),
  });
  const placement = new FullscreenPlacement(win as unknown as BrowserWindow, {
    getAllDisplays: () => displays,
    getDisplayMatching: ({ x, y }) => y < 0 ? above : x < 0 ? left : primary,
  });
  function enter() {
    win.full = true;
    win.frame = left.bounds;
    win.emit('resized');
    win.emit('enter-full-screen');
  }
  function leave(frame = wrong) {
    win.full = false;
    win.frame = frame;
    win.emit('moved');
    win.emit('leave-full-screen');
  }
  enter();
  return { win, enter, leave, placement, unplug: () => { displays = [primary]; } };
}

test('restores the last normal frame on a display left of the primary', async () => {
  const { win, leave } = setup();
  leave();
  await settle();
  expect(win.setBounds).toHaveBeenCalledWith(original, false);
});

test('follows a moved fullscreen Space and fits a smaller display above the primary', async () => {
  const { win, leave } = setup();
  win.frame = above.bounds;
  win.emit('moved');
  leave();
  await settle();
  expect(win.setBounds).toHaveBeenCalledWith({ x: 100, y: -695, width: 980, height: 695 }, false);
});

test.each(['correct display', 'unplugged', 'reentered', 'disposed'])('leaves placement alone when %s', async reason => {
  const f = setup();
  f.leave(reason === 'correct display' ? original : wrong);
  if (reason === 'unplugged') f.unplug();
  if (reason === 'reentered') f.enter();
  if (reason === 'disposed') f.placement.dispose();
  await settle();
  expect(f.win.setBounds).not.toHaveBeenCalled();
});
