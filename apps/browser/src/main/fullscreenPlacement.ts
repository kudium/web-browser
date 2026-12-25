import type { BrowserWindow, Display, Rectangle, Screen } from 'electron';

type Displays = Pick<Screen, 'getDisplayMatching' | 'getAllDisplays'>;

// AppKit can return a window to its old desktop when a fullscreen Space
// changes displays. Keep the normal frame relative to its display's work area.
export class FullscreenPlacement {
  private normal: Rectangle;
  private destination?: Display;
  private pending?: ReturnType<typeof setImmediate>;

  constructor(private window: BrowserWindow, private displays: Displays) {
    this.normal = window.getBounds();
    window.on('moved', this.changed);
    window.on('resized', this.changed);
    window.on('enter-full-screen', this.enter);
    window.on('leave-full-screen', this.leave);
  }

  private changed = () => {
    const win = this.window;
    if (win.isDestroyed() || this.pending || win.isMinimized()) return;
    const frame = win.getBounds();
    const display = this.displays.getDisplayMatching(frame);
    // A move during exit can already contain the wrong windowed frame.
    if (frame.width === display.bounds.width && frame.height === display.bounds.height) {
      if (this.destination && win.isFullScreen()) this.destination = display;
    } else if (!this.destination && !win.isFullScreen() && !win.isSimpleFullScreen()) {
      this.normal = frame;
    }
  };

  enter = () => {
    if (this.pending) clearImmediate(this.pending);
    this.pending = undefined;
    const frame = this.window.getBounds();
    // Simple fullscreen is entered explicitly, before the frame changes.
    if (!this.window.isFullScreen()) this.normal = frame;
    this.destination = this.displays.getDisplayMatching(frame);
  };

  leave = () => {
    const destination = this.destination;
    if (!destination || this.pending) return;
    this.pending = setImmediate(() => {
      this.pending = undefined;
      this.destination = undefined;
      const win = this.window;
      if (win.isDestroyed() || win.isMinimized() || win.isFullScreen() || win.isSimpleFullScreen()) return;
      const frame = win.getBounds();
      const target = this.displays.getAllDisplays().find(display => display.id === destination.id);
      if (!target || this.displays.getDisplayMatching(frame).id === target.id) {
        this.normal = frame;
        return;
      }
      const area = target.workArea;
      const source = this.displays.getDisplayMatching(this.normal).workArea;
      const width = Math.min(this.normal.width, area.width);
      const height = Math.min(this.normal.height, area.height);
      const x = area.x + Math.min(Math.max(0, this.normal.x - source.x), area.width - width);
      const y = area.y + Math.min(Math.max(0, this.normal.y - source.y), area.height - height);
      this.normal = { x, y, width, height };
      win.setBounds(this.normal, false);
    });
  };

  dispose() {
    if (this.pending) clearImmediate(this.pending);
    this.window.removeListener('moved', this.changed);
    this.window.removeListener('resized', this.changed);
    this.window.removeListener('enter-full-screen', this.enter);
    this.window.removeListener('leave-full-screen', this.leave);
  }
}
