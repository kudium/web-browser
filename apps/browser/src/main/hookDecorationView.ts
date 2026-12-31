import { attachWorkspaceView } from './browserWindowLayers';
import { BrowserWindow, WebContentsView, type WebPreferences } from 'electron';
import { EventEmitter } from 'events';
import { clipSidebarPanelBounds } from '../browser/sidebarPanels';
/** The same owned, clipped native-view primitive used by sidebar panels, with a scene lifecycle facade. */
export class HookDecorationView extends EventEmitter {
  readonly view: WebContentsView;
  private closed = false;
  private attached = true;
  constructor(
    private owner: BrowserWindow,
    preferences: WebPreferences,
  ) {
    super();
    this.view = new WebContentsView({ webPreferences: { ...preferences, focusOnNavigation: false } });
    this.view.setBackgroundColor('#00000000');
    this.view.setVisible(false);
    attachWorkspaceView(owner, this.view);
    this.webContents.once('destroyed', () => {
      this.detach();
      this.closed = true;
      this.emit('closed');
    });
    this.webContents.on('unresponsive', () => this.emit('unresponsive'));
  }
  get webContents() {
    return this.view.webContents;
  }
  isDestroyed() {
    return this.closed || this.webContents.isDestroyed();
  }
  getBounds() {
    return this.view.getBounds();
  }
  setBounds(
    bounds: { x: number; y: number; width: number; height: number },
    _animate?: boolean,
  ) {
    if (this.isDestroyed() || this.owner.isDestroyed()) return;
    const clipped = clipSidebarPanelBounds(
      bounds,
      this.owner.getContentBounds(),
    );
    if (clipped) this.view.setBounds(clipped);
    else this.hide();
  }
  showInactive() {
    if (!this.isDestroyed()) this.view.setVisible(true);
  }
  hide() {
    if (!this.isDestroyed()) this.view.setVisible(false);
  }
  private detach() {
    if (!this.attached) return;
    this.attached = false;
    if (!this.owner.isDestroyed())
      this.owner.contentView.removeChildView(this.view);
  }
  destroy() {
    if (this.isDestroyed()) return;
    this.detach();
    this.webContents.close({ waitForBeforeUnload: false });
  }
}
