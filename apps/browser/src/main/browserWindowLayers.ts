import type { BrowserWindow, View } from 'electron';

// Every workspace attachment goes below the authentication surface, even when
// background AI adds a tab, a floating panel docks or a full-screen page moves.
const covers = new WeakMap<BrowserWindow, View>();

export function setLockCover(win: BrowserWindow, cover?: View) {
  const previous = covers.get(win);
  if (previous && !win.isDestroyed()) win.contentView.removeChildView(previous);
  if (cover) {
    covers.set(win, cover);
    win.contentView.addChildView(cover);
  } else covers.delete(win);
}

export function isLockCover(win: BrowserWindow, view: View) {
  return covers.get(win) === view;
}

export function attachWorkspaceView(win: BrowserWindow, view: View) {
  const root = win.contentView;
  if (!covers.has(win)) root.addChildView(view);
  else {
    // Electron raises an existing child to the top regardless of the index.
    if (root.children.includes(view)) root.removeChildView(view);
    root.addChildView(view, root.children.length - 1);
  }
}

export function frontWorkspaceView(win: BrowserWindow) {
  return win.contentView.children.at(covers.has(win) ? -2 : -1);
}
