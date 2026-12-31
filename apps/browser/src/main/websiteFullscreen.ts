import { isLockCover } from './browserWindowLayers';
import type { BrowserWindow, WebContents, WebContentsView, View, Rectangle, Screen } from 'electron';
import { FullscreenPlacement } from './fullscreenPlacement';
import { onWindowClosed } from './windowLifecycle';

const fullscreenOwners = new WeakSet<BrowserWindow>();
export const isWebsiteFullscreen = (window: BrowserWindow) => fullscreenOwners.has(window);
type Entry = { view: WebContentsView; contents: WebContents; owner: () => BrowserWindow; radius: number; cleanup: () => void };
type Presentation = { entry: Entry; simple: boolean; saved: Map<View, { bounds: Rectangle; visible: boolean }> };

/** Website fullscreen stays in the current macOS Space. A native fullscreen
 * window chosen by the user remains fullscreen when the website exits. */
export const websiteFullscreenPreferences = {
  disableHtmlFullscreenWindowResize: process.platform === 'darwin',
};

export class WebsiteFullscreen {
  private entries = new Map<WebContents, Entry>();
  private watched = new Map<BrowserWindow, () => void>();
  private placements = new WeakMap<BrowserWindow, FullscreenPlacement>();
  private presentations = new Map<BrowserWindow, Presentation>();
  private exiting = new WeakMap<BrowserWindow, Entry>();
  private pending = new WeakMap<BrowserWindow, { entry: Entry; time: number }>();
  constructor(private changed: (window: BrowserWindow, active: boolean, contents: WebContents) => void = () => {}, private displays?: Screen) {}
  active(window: BrowserWindow) { return this.presentations.has(window); }
  contents(window: BrowserWindow) { return this.presentations.get(window)?.entry.contents; }
  watch(window: BrowserWindow) {
    if (this.watched.has(window)) return;
    if (process.platform === 'darwin' && this.displays) {
      this.placements.set(window, new FullscreenPlacement(window, this.displays));
    }
    const enter = () => {
      this.exiting.delete(window);
      const pending = this.pending.get(window);
      this.pending.delete(window);
      const entry = pending && Date.now() - pending.time < 5000 && this.valid(pending.entry, window)
        ? pending.entry : [...this.entries.values()].find(candidate => this.valid(candidate, window) && candidate.contents.isFocused());
      if (!entry || !entry.view.getVisible()) return;
      const previous = this.presentations.get(window);
      if (previous?.entry === entry) { this.present(window); return; }
      this.leave(window);
      const simple = websiteFullscreenPreferences.disableHtmlFullscreenWindowResize &&
        !window.isFullScreen() && !window.isSimpleFullScreen();
      this.presentations.set(window, { entry, simple, saved: new Map() });
      fullscreenOwners.add(window);
      if (simple) {
        this.placements.get(window)?.enter();
        window.setSimpleFullScreen(true);
      }
      this.present(window);
      this.changed(window, true, entry.contents);
      if (!entry.contents.isDestroyed()) entry.contents.focus();
    };
    // Escape can arrive while macOS is still entering fullscreen. Electron
    // may report HTML exit before Chromium clears document.fullscreenElement.
    const leave = () => {
      const presentation = this.presentations.get(window);
      if (!presentation) return;
      if (!presentation.simple && window.isFullScreen()) this.exiting.set(window, presentation.entry);
      this.leave(window);
    };
    const nativeLeave = () => {
      const entry = this.exiting.get(window);
      this.exiting.delete(window);
      // A late native exit belongs to the prior Space, never to a new
      // in-place website presentation.
      if (this.presentations.get(window)?.simple) return;
      if (this.active(window)) this.exit(window);
      else if (entry && this.valid(entry, window)) this.exitDocument(entry.contents);
    };
    let scheduled: ReturnType<typeof setImmediate> | undefined;
    const resize = () => {
      if (!this.active(window) || scheduled) return;
      scheduled = setImmediate(() => { scheduled = undefined; this.present(window); });
    };
    const stopClosed = onWindowClosed(window, () => { this.leave(window); cleanup(); });
    const cleanup = () => {
      if (scheduled) clearImmediate(scheduled);
      this.exiting.delete(window);
      stopClosed();
      window.removeListener('enter-html-full-screen', enter);
      window.removeListener('leave-html-full-screen', leave);
      window.removeListener('leave-full-screen', nativeLeave);
      window.removeListener('resize', resize);
      this.placements.get(window)?.dispose();
      this.placements.delete(window);
      this.watched.delete(window);
    };
    window.on('enter-html-full-screen', enter);
    window.on('leave-html-full-screen', leave);
    window.on('leave-full-screen', nativeLeave);
    window.on('resize', resize);
    this.watched.set(window, cleanup);
  }
  observe(view: WebContentsView, owner: () => BrowserWindow, radius = 12) {
    const contents = view.webContents;
    if (this.entries.has(contents)) return;
    const entry: Entry = { view, contents, owner, radius, cleanup: () => {} };
    const navigating = (_event: unknown, _url: string, inPlace: boolean, mainFrame: boolean) => { if (!inPlace && mainFrame) this.exitContents(contents); };
    const gone = () => this.exitContents(contents);
    const cleanup = () => {
      gone();
      this.entries.delete(contents);
      contents.removeListener('did-start-navigation', navigating);
      contents.removeListener('render-process-gone', gone);
      contents.removeListener('destroyed', cleanup);
    };
    entry.cleanup = cleanup;
    this.entries.set(contents, entry);
    contents.on('did-start-navigation', navigating);
    contents.on('render-process-gone', gone);
    contents.once('destroyed', cleanup);
    this.watch(owner());
  }
  prepare(contents: WebContents) {
    const entry = this.entries.get(contents);
    if (!entry || contents.isDestroyed()) return;
    const owner = entry.owner();
    if (this.valid(entry, owner) && entry.view.getVisible()) { this.watch(owner); this.pending.set(owner, { entry, time: Date.now() }); }
  }
  private valid(entry: Entry, owner: BrowserWindow) {
    return !owner.isDestroyed() && !entry.contents.isDestroyed() && entry.owner() === owner && owner.contentView.children.includes(entry.view);
  }
  /** Keep the latest normal geometry while renderer resize IPC continues. */
  retain(window: BrowserWindow, view: WebContentsView, bounds: Rectangle | undefined, visible: boolean) {
    const presentation = this.presentations.get(window);
    if (!presentation) return false;
    presentation.saved.set(view, { bounds: bounds || presentation.saved.get(view)?.bounds || view.getBounds(), visible });
    return true;
  }
  present(window: BrowserWindow) {
    const presentation = this.presentations.get(window);
    if (!presentation) return;
    if (!this.valid(presentation.entry, window)) { this.exit(window); return; }
    // Keep the video attached throughout the native fullscreen transition.
    // Hiding siblings exposes the entire page without reordering native views.
    const { view } = presentation.entry;
    for (const child of window.contentView.children) {
      if (isLockCover(window, child)) continue;
      if (!presentation.saved.has(child)) presentation.saved.set(child, { bounds: child.getBounds(), visible: child.getVisible() });
      if (child !== view && child.getVisible()) child.setVisible(false);
    }
    view.setBorderRadius(0);
    if (!view.getVisible()) view.setVisible(true);
    const { width, height } = window.getContentBounds();
    const bounds = view.getBounds();
    if (bounds.x || bounds.y || bounds.width !== width || bounds.height !== height) view.setBounds({ x: 0, y: 0, width, height });
  }
  private leave(window: BrowserWindow) {
    const presentation = this.presentations.get(window);
    if (!presentation) return;
    this.presentations.delete(window);
    fullscreenOwners.delete(window);
    if (!window.isDestroyed()) {
      if (presentation.simple && window.isSimpleFullScreen()) {
        window.setSimpleFullScreen(false);
        this.placements.get(window)?.leave();
      }
      for (const [child, saved] of presentation.saved) if (window.contentView.children.includes(child)) {
        // A destroyed WebContentsView may still be in the parent's child list.
        if (child === presentation.entry.view && presentation.entry.contents.isDestroyed()) continue;
        child.setBounds(saved.bounds);
        child.setVisible(saved.visible);
      }
      if (!presentation.entry.contents.isDestroyed()) presentation.entry.view.setBorderRadius(presentation.entry.radius);
      this.changed(window, false, presentation.entry.contents);
    }
  }
  exit(window: BrowserWindow) {
    const presentation = this.presentations.get(window);
    if (!presentation) return;
    this.leave(window);
    this.exitDocument(presentation.entry.contents);
  }
  private exitDocument(contents: WebContents) {
    if (contents.isDestroyed()) return;
    // Never wait on the page to restore browser controls.
    void contents.executeJavaScript('document.fullscreenElement && document.exitFullscreen()').catch(() => {});
  }
  exitContents(contents: WebContents) {
    for (const window of this.watched.keys()) {
      if (this.exiting.get(window)?.contents === contents) this.exiting.delete(window);
      if (this.pending.get(window)?.entry.contents === contents) this.pending.delete(window);
      if (this.contents(window) === contents) this.exit(window);
    }
  }
  refresh() { for (const window of this.presentations.keys()) this.present(window); }
  dispose() {
    for (const window of this.presentations.keys()) this.exit(window);
    for (const cleanup of [...this.watched.values()]) cleanup();
    for (const entry of [...this.entries.values()]) entry.cleanup();
  }
}
