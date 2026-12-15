import { BrowserWindow } from 'electron';
import { onWindowClosed } from './windowLifecycle';
import type { NativeShortcutHint } from '../browser/nativeUi';
import { shortcutHintBadgeStyles } from '../browser/shortcutHintStyles';

const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'none'"><style>html,body{margin:0;background:transparent;overflow:hidden}${shortcutHintBadgeStyles}</style>`;

export function validateShortcutHints(
  value: unknown,
): asserts value is NativeShortcutHint[] {
  if (
    !Array.isArray(value) ||
    value.length > 256 ||
    value.some(
      (hint) =>
        !hint ||
        typeof hint.label !== 'string' ||
        hint.label.length > 32 ||
        typeof hint.dark !== 'boolean' ||
        typeof hint.disabled !== 'boolean' ||
        ![hint.x, hint.y, hint.width, hint.height].every(Number.isFinite) ||
        hint.x < 0 ||
        hint.y < 0 ||
        hint.x > 20000 ||
        hint.y > 20000 ||
        hint.width <= 0 ||
        hint.width > 256 ||
        hint.height <= 0 ||
        hint.height > 64,
    )
  )
    throw new Error('Invalid shortcut hints');
}

/** One reusable mouse-transparent child window above all native page views. */
export class NativeShortcutHints {
  private window?: BrowserWindow;
  private ready?: Promise<void>;
  private version = 0;
  constructor(private owner: BrowserWindow) {
    ['blur', 'hide', 'minimize', 'move', 'resize'].forEach((event) =>
      owner.on(event as 'blur', this.hide),
    );
    owner.webContents.on('did-start-navigation', this.hide);
    onWindowClosed(owner, () => {
      this.hide();
      if (this.window && !this.window.isDestroyed()) this.window.destroy();
    });
  }
  hide = () => {
    this.version += 1;
    if (this.window && !this.window.isDestroyed()) this.window.hide();
  };
  async update(hints: NativeShortcutHint[]) {
    validateShortcutHints(hints);
    const version = ++this.version;
    if (!hints.length || this.owner.isDestroyed() || !this.owner.isFocused()) {
      this.hide();
      return false;
    }
    if (!this.window || this.window.isDestroyed()) {
      this.window = new BrowserWindow({
        parent: this.owner,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        focusable: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        hasShadow: false,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false,
        },
      });
      this.window.setIgnoreMouseEvents(true, { forward: true });
      this.window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      this.window.webContents.on('will-navigate', (event) =>
        event.preventDefault(),
      );
      this.ready = this.window.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(html)}`,
      );
    }
    const overlay = this.window;
    const live = () =>
      version === this.version &&
      !overlay.isDestroyed() &&
      !this.owner.isDestroyed() &&
      this.owner.isFocused();
    try {
      await this.ready;
      if (!live()) return false;
      overlay.setBounds(this.owner.getContentBounds());
      overlay.webContents.setZoomFactor(this.owner.webContents.getZoomFactor());
      await overlay.webContents.executeJavaScript(`(()=>{
      const hints=${JSON.stringify(hints)};const fragment=document.createDocumentFragment();
      for(const hint of hints){const badge=document.createElement('kbd');badge.className='shortcut-hint-badge';
        badge.textContent=hint.label;badge.dataset.dark=String(hint.dark);badge.dataset.disabled=String(hint.disabled);
        Object.assign(badge.style,{left:hint.x+'px',top:hint.y+'px',width:hint.width+'px',height:hint.height+'px'});
        fragment.appendChild(badge);}document.body.replaceChildren(fragment);
      })()`);
    } catch (error) {
      if (!live()) return false;
      throw error;
    }
    if (!live()) return false;
    overlay.showInactive();
    return true;
  }
}
