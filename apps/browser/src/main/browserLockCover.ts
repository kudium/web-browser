import { nativeTheme, View, WebContentsView, webContents } from 'electron';
import type { BrowserWindow, WebContents } from 'electron';
import { setLockCover } from './browserWindowLayers';
import { browserLockDocument } from './browserLockScreen';

// Keep an opaque native backing even if the isolated lock renderer has not
// painted yet or has to restart. Never copy a page image into the lock UI.
export function mountLockCover(
  win: BrowserWindow,
  preload: string,
  trusted: Set<WebContents>,
  removed: () => void,
) {
  const root = win.contentView;
  const prior = win.isFocused() ? webContents.getFocusedWebContents() : null;
  const backing = new View();
  backing.setBackgroundColor(
    nativeTheme.shouldUseDarkColors ? '#292a2c' : '#d7d9da',
  );
  const resize = () => {
    const { width, height } = root.getBounds();
    const bounds = { x: 0, y: 0, width, height };
    backing.setBounds(bounds);
    view?.setBounds(bounds);
  };
  let view: WebContentsView | undefined;
  let leaving = false;
  let closed = false;
  let timer: NodeJS.Timeout | undefined;
  resize();
  setLockCover(win, backing);
  root.on('bounds-changed', resize);
  const focus = () => {
    const wc = view?.webContents;
    if (
      closed ||
      leaving ||
      win.isDestroyed() ||
      !win.isFocused() ||
      !wc ||
      wc.isDestroyed()
    )
      return;
    if (!wc.isFocused()) wc.focus();
  };
  win.on('focus', focus);
  const dispose = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    root.removeListener('bounds-changed', resize);
    win.removeListener('focus', focus);
    win.removeListener('closed', dispose);
    setLockCover(win);
    if (view) {
      const wc = view.webContents;
      trusted.delete(wc);
      if (!wc.isDestroyed()) wc.close();
    }
    removed();
    if (leaving && !win.isDestroyed() && win.isFocused()) {
      if (
        prior &&
        !prior.isDestroyed() &&
        (win.webContents === prior ||
          root.children.some(
            (child) =>
              child instanceof WebContentsView && child.webContents === prior,
          ))
      )
        prior.focus();
      else win.webContents.focus();
    }
  };
  win.once('closed', dispose);
  const load = () => {
    if (closed || leaving || win.isDestroyed()) return;
    const child = new WebContentsView({
      webPreferences: {
        preload,
        partition: 'kudium-browser-lock',
        additionalArguments: ['--kudium-browser-lock'],
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: false,
        spellcheck: false,
        webSecurity: true,
        focusOnNavigation: false,
      },
    });
    view = child;
    const wc = child.webContents;
    trusted.add(wc);
    child.setBackgroundColor('#00000000');
    backing.addChildView(child);
    resize();
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (event) => event.preventDefault());
    wc.once('did-finish-load', focus);
    wc.once('render-process-gone', () => {
      if (!wc.isDestroyed()) wc.close();
    });
    wc.once('destroyed', () => {
      trusted.delete(wc);
      if (closed || win.isDestroyed()) return;
      backing.removeChildView(child);
      view = undefined;
      if (!leaving) timer = setTimeout(load, 200);
    });
    void wc
      .loadURL(
        'data:text/html;charset=utf-8,' +
          encodeURIComponent(browserLockDocument),
      )
      .catch(() => {
        if (!wc.isDestroyed()) wc.close();
      });
    focus();
  };
  load();
  return {
    focus,
    dispose,
    leaving: () => leaving,
    reset() {
      const wc = view?.webContents;
      if (wc && !wc.isDestroyed()) wc.send('browser-lock-reset');
    },
    reveal() {
      if (closed || leaving) return;
      leaving = true;
      clearTimeout(timer);
      const wc = view?.webContents;
      if (!wc || wc.isDestroyed() || !win.isVisible() || win.isMinimized()) {
        dispose();
        return;
      }
      trusted.delete(wc);
      // Only make the backing transparent after main-process authentication.
      backing.setBackgroundColor('#00000000');
      wc.send('browser-lock-reveal');
      timer = setTimeout(dispose, 190);
    },
  };
}
