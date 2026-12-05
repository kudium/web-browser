import type { BrowserWindow, WebContents, WebContentsView, View, Rectangle } from 'electron';
import { onWindowClosed } from './windowLifecycle';

const fullscreenOwners = new WeakSet<BrowserWindow>();
export const isWebsiteFullscreen = (window: BrowserWindow) => fullscreenOwners.has(window);
type Entry = { view: WebContentsView; contents: WebContents; owner: () => BrowserWindow; radius: number; cleanup: () => void };
type Presentation = { entry: Entry; saved: Map<View, { bounds: Rectangle; visible: boolean }> };

/** Electron owns the HTML fullscreen transition. We only present its requesting
 * view over chrome and restore retained native views, never toggle app fullscreen. */
export class WebsiteFullscreen {
  private entries = new Map<WebContents, Entry>();
  private watched = new Map<BrowserWindow, () => void>();
  private presentations = new Map<BrowserWindow, Presentation>();
  private pending = new WeakMap<BrowserWindow, { entry: Entry; time: number }>();
  constructor(private changed: (window: BrowserWindow, active: boolean, contents: WebContents) => void = () => {}) {}
  active(window: BrowserWindow) { return this.presentations.has(window); }
  contents(window: BrowserWindow) { return this.presentations.get(window)?.entry.contents; }
  watch(window: BrowserWindow) {
    if (this.watched.has(window)) return;
    const enter = () => {
      const pending = this.pending.get(window);
      this.pending.delete(window);
      const entry = pending && Date.now() - pending.time < 5000 && this.valid(pending.entry, window)
        ? pending.entry : [...this.entries.values()].find(candidate => this.valid(candidate, window) && candidate.contents.isFocused());
      if (!entry || !entry.view.getVisible()) return;
      const previous = this.presentations.get(window);
      if (previous?.entry === entry) { this.present(window); return; }
      this.leave(window);
      this.presentations.set(window, { entry, saved: new Map() });
      fullscreenOwners.add(window);
      this.present(window);
      this.changed(window, true, entry.contents);
      if (!entry.contents.isDestroyed()) entry.contents.focus();
    };
    const leave = () => this.leave(window);
    let scheduled: ReturnType<typeof setImmediate> | undefined;
    const resize = () => {
      if (!this.active(window) || scheduled) return;
      scheduled = setImmediate(() => { scheduled = undefined; this.present(window); });
    };
    const exit = () => this.exit(window);
    const stopClosed = onWindowClosed(window, () => { this.leave(window); cleanup(); });
    const cleanup = () => {
      if (scheduled) clearImmediate(scheduled);
      stopClosed();
      window.removeListener('enter-html-full-screen', enter);
      window.removeListener('leave-html-full-screen', leave);
      window.removeListener('leave-full-screen', exit);
      window.removeListener('resize', resize);
      this.watched.delete(window);
    };
    window.on('enter-html-full-screen', enter);
    window.on('leave-html-full-screen', leave);
    window.on('leave-full-screen', exit);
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
    const { view } = presentation.entry;
    for (const child of window.contentView.children) {
      if (!presentation.saved.has(child)) presentation.saved.set(child, { bounds: child.getBounds(), visible: child.getVisible() });
      if (child !== view && child.getVisible()) child.setVisible(false);
    }
    view.setBorderRadius(0);
    if (!view.getVisible()) view.setVisible(true);
    const { width, height } = window.getContentBounds();
    const bounds = view.getBounds();
    if (bounds.x || bounds.y || bounds.width !== width || bounds.height !== height) view.setBounds({ x: 0, y: 0, width, height });
    if (window.contentView.children.at(-1) !== view) window.contentView.addChildView(view);
  }
  private leave(window: BrowserWindow) {
    const presentation = this.presentations.get(window);
    if (!presentation) return;
    this.presentations.delete(window);
    fullscreenOwners.delete(window);
    if (!window.isDestroyed()) {
      const order = [...presentation.saved.keys()].filter(child => window.contentView.children.includes(child));
      for (const [child, saved] of presentation.saved) if (window.contentView.children.includes(child)) {
        // A destroyed WebContentsView may still be in the parent's child list.
        if (child === presentation.entry.view && presentation.entry.contents.isDestroyed()) continue;
        child.setBounds(saved.bounds);
        child.setVisible(saved.visible);
      }
      if (order.some((child, index) => window.contentView.children[index] !== child)) {
        for (const child of order) if (child !== presentation.entry.view || !presentation.entry.contents.isDestroyed()) window.contentView.addChildView(child);
      }
      if (!presentation.entry.contents.isDestroyed()) presentation.entry.view.setBorderRadius(presentation.entry.radius);
      this.changed(window, false, presentation.entry.contents);
    }
  }
  exit(window: BrowserWindow) {
    const presentation = this.presentations.get(window);
    if (!presentation) return;
    this.leave(window);
    if (!presentation.entry.contents.isDestroyed()) {
      // Fixed browser-owned code. A busy renderer cannot block layout recovery.
      void presentation.entry.contents.executeJavaScript('document.fullscreenElement && document.exitFullscreen()').catch(() => {});
    }
  }
  exitContents(contents: WebContents) {
    for (const [window, presentation] of this.presentations) if (presentation.entry.contents === contents) this.exit(window);
  }
  refresh() { for (const window of this.presentations.keys()) this.present(window); }
  dispose() {
    for (const window of this.presentations.keys()) this.exit(window);
    for (const cleanup of [...this.watched.values()]) cleanup();
    for (const entry of [...this.entries.values()]) entry.cleanup();
  }
}
