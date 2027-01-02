import { nativePanelHeader, trackNativePanelDrag } from './nativePanelDrag';
import { panelTitleBar, panelWindowBounds } from './panelWindowBounds';
import { attachWorkspaceView } from './browserWindowLayers';
import { registerTabNavigationKeys } from './tabNavigationKeys';
import { BrowserWindow, ipcMain, WebContentsView } from 'electron';
import type { Session } from 'electron';
import { capturePagePNG } from './aiScreenshot';
import { presentSnapshots, withinSnapshotDeadline } from './snapshotPresentation';
import type { BrowserSnapshot } from '../browser/contracts';
import { clipSidebarPanelBounds } from '../browser/sidebarPanels';
import { isWebsiteFullscreen } from './websiteFullscreen';
import { PANEL_HEADER_HEIGHT, PANEL_INNER_RADIUS } from '../browser/panelFrame';
import type {
  SidebarPanelInfo,
  SidebarPanelRequest,
  PanelDropPoint,
  SidebarPanelState,
  SidebarPanelTarget,
  SidebarPanelBounds,
} from '../browser/sidebarPanels';

export interface SidebarPanelProvider {
  info: SidebarPanelInfo;
  /** Panels in one group can follow the active tab without taking over Chat. */
  groupId?: string;
  hookOutputKey?: string;
  contentKey: string;
  available?: () => boolean;
  createView: () => WebContentsView;
  manage?: () => void | Promise<unknown>;
  opened?: () => void;
  closed?: () => void;
}

/** Native content is registered by main-process features, never by renderer URLs. */
export class SidebarPanelRegistry {
  private lanes = new Map<string, SidebarPanelRegistry>();
  private refreshing = false;
  private entries = new Map<
    string,
    { provider: SidebarPanelProvider; view?: WebContentsView; shown?: boolean }
  >();
  private suspended = false;
  private snapshot?: BrowserSnapshot;
  private preparingView?: WebContentsView;
  private captureController?: AbortController;
  private suspensionRevision = 0;
  private suspensionWork: Promise<void> = Promise.resolve();
  activeSession?: Session;
  activeGroup?: string;
  activeSourceId?: string;
  private sourceSelections = new Map<string, string>();
  private activeId?: string;
  private history: string[] = [];
  private historyIndex = -1;
  private preferredGroup?: string;
  private preferredHookOutput?: string;
  targetGroup?: string;
  private targets: SidebarPanelTarget[] = [];
  private onTarget?: (id?: string) => void;
  private focusedGroup?: string;
  private lastBounds?: SidebarPanelBounds;
  private request = 0;
  private automaticHook = false;
  private error?: string;
  private floating?: {
    window: BrowserWindow;
    id: string;
    view: WebContentsView;
  };
  constructor(private window: BrowserWindow, private independent = false, private changed?: () => void) {}
  private laneKey(provider: SidebarPanelProvider) {
    // Tab-specific extension documents share their existing logical panel.
    // Separate extensions and individual hook outputs retain independent lanes.
    if (provider.info.kind === 'hook' && provider.info.sourceId) return 'page-hooks';
    return provider.info.kind === 'extension' ? provider.info.key || provider.info.id : provider.info.id;
  }
  private laneFor(id: string) {
    const provider = this.entries.get(id)?.provider;
    return provider && this.lanes.get(this.laneKey(provider));
  }
  state(): SidebarPanelState {
    const selected = this.independent ? this.laneFor(this.activeId || '')?.state() : undefined;
    return {
      panels: [...this.entries.values()]
        .filter(({ provider }) => provider.available?.() !== false)
        .map(({ provider }) => ({ ...provider.info, canManage: !!provider.manage })),
      activeId: this.activeId,
      ...(this.independent && { openedPanels: [...this.lanes.values()].flatMap(lane => {
        const state = lane.state();
        return state.activeId ? [{ id: state.activeId, floating: state.floating, error: state.error, snapshot: state.snapshot }] : [];
      }) }),
      canGoBack: this.historyTarget(-1) !== undefined,
      canGoForward: this.historyTarget(1) !== undefined,
      openRequest: this.request,
      ...(this.automaticHook && { automaticHook: true }),
      floating: selected?.floating ?? Boolean(this.floating),
      targets: this.targets,
      targetGroup: this.targetGroup,
      snapshot: selected?.snapshot ?? (this.snapshot?.id === this.activeId && !this.floating ? this.snapshot : undefined),
      ...((selected?.error || this.error) && { error: selected?.error || this.error }),
    };
  }
  private remember(id: string) {
    if (this.history[this.historyIndex] === id) return;
    this.history = this.history.slice(0, this.historyIndex + 1);
    this.history.push(id);
    if (this.history.length > 50) this.history.shift();
    this.historyIndex = this.history.length - 1;
  }
  private historyTarget(direction: -1 | 1) {
    if (!this.activeId && direction === 1) return undefined;
    const start = this.historyIndex + (!this.activeId && direction === -1 ? 0 : direction);
    for (let index = start; index >= 0 && index < this.history.length; index += direction) {
      const entry = this.entries.get(this.history[index]);
      if (entry && entry.provider.available?.() !== false) return index;
    }
    return undefined;
  }
  navigate(direction: -1 | 1) {
    const index = this.historyTarget(direction);
    if (index === undefined) return;
    const previous = this.historyIndex;
    this.historyIndex = index;
    try { this.activate(this.history[index], true, undefined, false); }
    catch (error) { this.historyIndex = previous; throw error; }
  }
  async manage(id: string) {
    const entry = this.entries.get(id);
    if (!entry?.provider.manage || entry.provider.available?.() === false) throw new Error('Panel management is unavailable.');
    await entry.provider.manage();
  }
  private publish() {
    if (this.refreshing) return;
    if (this.changed) { this.changed(); return; }
    if (!this.window.isDestroyed() && !this.window.webContents.isDestroyed())
      this.window.webContents.send(
        'browser-sidebar-panels-changed',
        this.state(),
      );
  }
  register(provider: SidebarPanelProvider) {
    if (this.independent) {
      this.entries.set(provider.info.id, { provider });
      this.laneFor(provider.info.id)?.register(provider);
      this.refresh();
      return;
    }
    const old = this.entries.get(provider.info.id);
    if (old?.provider.contentKey === provider.contentKey)
      old.provider = provider;
    else {
      if (old?.view) this.destroyView(old.view);
      this.entries.set(provider.info.id, { provider });
    }
    this.refresh();
    // Replacing an active document must restore its existing native slot even
    // when the renderer correctly suppresses an unchanged layout message.
    if (old?.shown && old.provider.contentKey !== provider.contentKey &&
      this.activeId === provider.info.id && this.lastBounds)
      this.layout(provider.info.id, this.lastBounds);
  }
  private destroyView(view: WebContentsView) {
    if (this.floating?.view === view) this.dock();
    if (!this.window.isDestroyed())
      this.window.contentView.removeChildView(view);
    const contents = view.webContents;
    if (contents && !contents.isDestroyed()) contents.close();
  }
  remove(id: string) {
    if (this.independent) {
      const provider = this.entries.get(id)?.provider;
      if (!provider) return;
      const key = this.laneKey(provider), lane = this.lanes.get(key);
      lane?.remove(id);
      this.entries.delete(id);
      if (![...this.entries.values()].some(entry => this.laneKey(entry.provider) === key)) {
        lane?.dispose(); this.lanes.delete(key);
      }
      this.refresh(); return;
    }
    const entry = this.entries.get(id);
    if (!entry) return;
    if (this.activeId === id) entry.provider.closed?.();
    for (const [source, selected] of this.sourceSelections)
      if (selected === id) this.sourceSelections.delete(source);
    if (entry.view) this.destroyView(entry.view);
    this.entries.delete(id);
    this.refresh();
  }
  refresh() {
    if (this.independent) {
      const selected = this.laneFor(this.activeId || '');
      this.refreshing = true;
      try { this.lanes.forEach(lane => lane.refresh()); }
      finally { this.refreshing = false; }
      this.activeId = selected?.state().activeId || [...this.lanes.values()].map(lane => lane.state().activeId).filter(Boolean).at(-1);
      this.publish(); return;
    }
    const current = this.entries.get(this.activeId || '');
    if (!current || current.provider.available?.() === false) {
      this.dock();
      current?.view?.setVisible(false);
      current?.provider.closed?.();
      const remembered = this.entries.get(this.sourceSelections.get(this.activeSourceId || '') || '');
      const preferred = this.preferredHookOutput && [...this.entries.values()].find(
        ({provider}) => provider.hookOutputKey === this.preferredHookOutput &&
          provider.info.sourceId === this.activeSourceId && provider.available?.() !== false,
      );
      const next = remembered?.provider.available?.() !== false && remembered
        ? remembered
        : preferred || this.preferredGroup &&
        [...this.entries.values()].find(
          ({ provider }) =>
            provider.groupId === this.preferredGroup &&
            provider.available?.() !== false,
        );
      this.activeId = next ? next.provider.info.id : undefined;
      if (next) {
        this.remember(next.provider.info.id); next.provider.opened?.();
        if (next.provider.info.sourceId && this.lastBounds) this.layout(next.provider.info.id, this.lastBounds);
      }
    }
    this.publish();
  }
  activate(id: string, reveal = true, hookGroupId?: string, recordHistory = true, manualRun = false) {
    const entry = this.entries.get(id);
    const hookReveal = Boolean(hookGroupId && entry?.provider.info.kind === 'hook' &&
      entry.provider.groupId === hookGroupId);
    const automatic = hookReveal && !!entry?.provider.info.sourceId && !manualRun;
    if (automatic && entry) {
      const source = entry.provider.info.sourceId;
      // Publishing another result never replaces a visible result on this tab.
      // Explicit picker choices and user-initiated hook runs still switch it.
      const lane = this.independent ? this.laneFor(id) : this;
      const current = lane?.entries.get(lane.activeId || '')?.provider;
      if (source !== this.activeSourceId && this.activeSourceId) return;
      if (this.targetGroup) return;
      if (current && current.info.sourceId === source && current.available?.() !== false) {
        // A preferred output may register after another hook on a new tab.
        // Restore it quietly, but never replace this tab's own selection.
        if (lane && source && !lane.sourceSelections.has(source) &&
            entry.provider.hookOutputKey && lane.preferredHookOutput === entry.provider.hookOutputKey &&
            current?.info.id !== id && entry.provider.available?.() !== false) {
          if (this.activeId === current.info.id) this.activeId = id;
          lane.activate(id, false, undefined, false);
        }
        return;
      }
    }
    if (hookReveal && this.targetGroup) {
      // Revealing page output must follow navigation, never pin or select a tab.
      this.setTarget(undefined);
    }
    // Keep background results registered without stealing the foreground tab.
    if (hookReveal && entry?.provider.available?.() === false) return;
    if (!entry || entry.provider.available?.() === false)
      throw new Error('Sidebar panel is unavailable in this tab.');
    if (reveal) this.automaticHook = automatic;
    if (this.independent) {
      const key = this.laneKey(entry.provider);
      let lane = this.lanes.get(key);
      if (!lane) {
        lane = new SidebarPanelRegistry(this.window, false, () => this.publish());
        this.lanes.set(key, lane);
        for (const item of this.entries.values()) if (this.laneKey(item.provider) === key) lane.register(item.provider);
        lane.setSession(this.activeSession, this.activeGroup, this.activeSourceId);
        void lane.setSuspended(this.suspended, true);
      }
      if (!automatic && entry.provider.hookOutputKey) {
        lane.preferredHookOutput = entry.provider.hookOutputKey;
        if (entry.provider.info.sourceId) lane.sourceSelections.set(entry.provider.info.sourceId, id);
      }
      lane.activate(id, false, undefined, false);
      this.activeId = id;
      if (recordHistory) this.remember(id);
      if (reveal) this.request++;
      this.publish(); return;
    }
    if (this.floating?.id === id) {
      this.focusFloating();
      return;
    }
    if (this.error && entry.view) {
      this.destroyView(entry.view);
      entry.view = undefined;
    }
    if (this.activeId !== id) {
      this.dock();
      const old = this.entries.get(this.activeId || '');
      old?.view?.setVisible(false);
      old?.provider.closed?.();
    }
    this.activeId = id;
    if (recordHistory) this.remember(id);
    this.preferredGroup = entry.provider.groupId;
    this.error = undefined;
    if (reveal) this.request += 1;
    // Independent hidden slots wait for their renderer's current geometry.
    // Reusing old scrolled-out bounds could briefly cover a neighboring column.
    if (this.lastBounds && (!this.changed || entry.shown)) this.layout(id, this.lastBounds);
    entry.provider.opened?.();
    this.publish();
  }
  close(id?: string) {
    if (this.independent) {
      const selected = id || this.activeId;
      if (selected) this.laneFor(selected)?.close();
      this.refresh(); return;
    }
    this.dock(undefined, false);
    const entry = this.entries.get(this.activeId || '');
    entry?.view?.setVisible(false);
    if (this.changed && entry) entry.shown = false;
    entry?.provider.closed?.();
    this.activeId = undefined;
    this.preferredGroup = undefined;
    this.error = undefined;
    this.publish();
  }
  setSuspended(value: boolean, fast = false): Promise<void> {
    if (this.independent) {
      this.suspended = value;
      return Promise.all([...this.lanes.values()].map(lane => lane.setSuspended(value, fast))).then(() => undefined);
    }
    if (this.suspended === value) return this.suspensionWork;
    this.suspended = value;
    this.captureController?.abort();
    const revision = ++this.suspensionRevision;
    this.preparingView = undefined;
    const entry = this.entries.get(this.activeId || '');
    const view = entry?.view;
    const contents = view?.webContents;
    if (value && !this.floating && entry?.shown && view && contents && !contents.isDestroyed()) {
      // Native views sit above HTML dialogs. Paint a captured replacement before
      // hiding the live view, preserving its document and scroll/draft state.
      this.preparingView = view;
      const controller = new AbortController();
      this.captureController = controller;
      const capture = contents.capturePage(undefined, { stayHidden: true, stayAwake: true })
        .then(image => { if (image.isEmpty?.()) throw new Error('Panel display surface is unavailable.'); return image.toDataURL(); })
        .catch(async () => `data:image/png;base64,${await capturePagePNG(contents, controller.signal)}`);
      this.suspensionWork = withinSnapshotDeadline(capture, fast ? 80 : undefined)
        .then(async image => {
        if (revision !== this.suspensionRevision || this.floating || entry.view !== view || this.activeId !== entry.provider.info.id) return;
        await presentSnapshots(this.window, image ? [{ id: entry.provider.info.id, ...this.lastBounds!, image }] : [], {
          selector: '.sidebar-panel-snapshot',
          publish: frames => { this.snapshot = frames[0]; this.publish(); },
        }, fast ? 80 : undefined);
        if (revision === this.suspensionRevision && entry.view === view) { controller.abort(); this.preparingView = undefined; view.setVisible(false); }
        return undefined;
      }).catch(() => {
        if (revision === this.suspensionRevision) { controller.abort(); this.preparingView = undefined; view.setVisible(false); }
      });
      return this.suspensionWork;
    }
    for (const [id, item] of this.entries)
      item.view?.setVisible(
        !this.error && item.provider.available?.() !== false && id === this.activeId &&
        (this.floating?.id === id || (!value && Boolean(item.shown))),
      );
    this.snapshot = undefined;
    this.publish();
    this.suspensionWork = Promise.resolve();
    return this.suspensionWork;
  }
  setSession(session?: Session, groupId?: string, sourceId?: string) {
    if (session === this.activeSession && groupId === this.activeGroup && sourceId === this.activeSourceId) return;
    const current = this.entries.get(this.activeId || '');
    if (current?.provider.info.sourceId && this.activeId)
      this.sourceSelections.set(current.provider.info.sourceId, this.activeId);
    this.activeSession = session;
    this.activeGroup = groupId;
    this.activeSourceId = sourceId;
    this.lanes.forEach(lane => lane.setSession(session, groupId, sourceId));
    this.refresh();
  }
  setTargets(targets: SidebarPanelTarget[], onTarget: (id?: string) => void) {
    const changed = JSON.stringify(targets) !== JSON.stringify(this.targets);
    this.targets = targets;
    this.onTarget = onTarget;
    if (
      this.targetGroup &&
      !targets.some((target) => target.id === this.targetGroup)
    )
      this.targetGroup = undefined;
    onTarget(this.targetGroup);
    if (changed) this.publish();
  }
  setTarget(groupId?: string) {
    if (groupId && !this.targets.some((target) => target.id === groupId))
      throw new Error('Group is unavailable');
    this.targetGroup = groupId;
    this.onTarget?.(groupId);
    this.refresh();
  }
  followFocusedGroup(groupId?: string) {
    const changed = this.focusedGroup !== undefined && this.focusedGroup !== groupId;
    this.focusedGroup = groupId;
    if (changed && this.targetGroup && this.targetGroup !== groupId)
      this.setTarget(undefined);
  }
  layout(id: string, bounds: SidebarPanelBounds | null) {
    if (this.independent) { this.laneFor(id)?.layout(id, bounds); return; }
    const entry = this.entries.get(id);
    if (this.floating?.id === id) return;
    if (
      id !== this.activeId ||
      !entry ||
      entry.provider.available?.() === false
    )
      return;
    if (!bounds) {
      entry.shown = false;
      entry.view?.setVisible(false);
      return;
    }
    if (this.error) return;
    const clipped = clipSidebarPanelBounds(
      bounds,
      this.window.getContentBounds(),
    );
    if (!clipped) {
      entry.shown = false;
      entry.view?.setVisible(false);
      return;
    }
    this.lastBounds = clipped;
    if (!entry.view?.webContents || entry.view.webContents.isDestroyed()) {
      try {
        entry.view = entry.provider.createView();
        const view = entry.view;
        registerTabNavigationKeys(view.webContents, () => this.window);
        const failed = () => {
          if (entry.view !== view) return;
          view.setVisible(false);
          entry.shown = false;
          this.error =
            'This sidebar panel could not load. Close it and try again.';
          this.publish();
        };
        view.webContents.on(
          'did-fail-load',
          (_event, _code, _description, _url, mainFrame) => {
            if (mainFrame) failed();
          },
        );
        view.webContents.on('render-process-gone', () => {
          failed();
          this.destroyView(view);
          entry.view = undefined;
        });
        entry.view.setBorderRadius(PANEL_INNER_RADIUS);
        entry.view.setVisible(false);
        attachWorkspaceView(this.window, entry.view);
      } catch {
        this.error =
          'Could not open this sidebar panel. Close it and try again.';
        this.publish();
        return;
      }
    }
    const previous = entry.view.getBounds();
    if (previous.x !== clipped.x || previous.y !== clipped.y || previous.width !== clipped.width || previous.height !== clipped.height) entry.view.setBounds(clipped);
    entry.shown = true;
    const visible = !this.suspended || this.preparingView === entry.view;
    if (entry.view.getVisible() !== visible) entry.view.setVisible(visible);
  }
  private focusFloating() {
    const panel = this.floating?.window;
    if (!panel || panel.isDestroyed()) return;
    if (panel.isMinimized()) panel.restore();
    panel.focus();
  }
  /** Reparent the existing view so extension state/session survive placement changes. */
  undock(requestedId?: string, point?: PanelDropPoint) {
    if (this.independent) { this.laneFor(requestedId || this.activeId || '')?.undock(requestedId, point); return; }
    if (requestedId && this.activeId !== requestedId) return;
    if (this.floating) {
      this.focusFloating();
      return;
    }
    this.captureController?.abort();
    ++this.suspensionRevision;
    this.preparingView = undefined;
    this.snapshot = undefined;
    const id = this.activeId;
    const entry = id && this.entries.get(id);
    if (!id || !entry || entry.provider.available?.() === false || this.error)
      return;
    if (!entry.view) {
      const bounds = this.window.getContentBounds();
      this.layout(id, {
        x: 0,
        y: 0,
        width: Math.min(500, bounds.width),
        height: Math.min(600, bounds.height),
      });
    }
    if (!entry.view) return;
    const view = entry.view;
    view.setBorderRadius(0);
    const child = new BrowserWindow({
      // The registry owns lifetime and routing. A native parent would keep
      // the panel above the workspace and move it with the browser on macOS.
      title: entry.provider.info.title,
      ...panelTitleBar,
      width: 520,
      height: 720,
      ...panelWindowBounds(point),
      minWidth: 320,
      minHeight: 240,
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    child.setMenu(null);
    this.window.contentView.removeChildView(view);
    attachWorkspaceView(child, view);
    this.floating = { window: child, id, view };
    trackNativePanelDrag(this.window, child, entry.provider.info);
    entry.shown = false;
    const resize = () => {
      if (child.isDestroyed() || this.floating?.window !== child) return;
      const { width, height } = child.getContentBounds();
      view.setBounds({
        x: 0,
        y: PANEL_HEADER_HEIGHT,
        width,
        height: Math.max(1, height - PANEL_HEADER_HEIGHT),
      });
      view.setVisible(!this.error && entry.provider.available?.() !== false);
    };
    child.on('resize', resize);
    child.on('close', (event) => {
      if (this.floating?.window !== child) return;
      event.preventDefault();
      this.close();
    });
    const dockURL = 'https://kudium.invalid/dock-sidebar-panel';
    child.webContents.on('will-navigate', (event, url) => {
      event.preventDefault();
      if (url !== dockURL || this.floating?.window !== child || this.window.isDestroyed()) return;
      if (this.window.isMinimized()) this.window.restore();
      this.dock();
      this.window.focus();
    });
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const html = nativePanelHeader(entry.provider.info.title, dockURL);
    resize();
    void child
      .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
      .then(() => {
        if (this.floating?.window === child && !child.isDestroyed())
          return child.show();
        return undefined;
      })
      .catch(() => {
        if (this.floating?.window === child) this.dock();
      });
    this.publish();
  }
  dock(id?: string, notify = true, windowId?: number) {
    if (this.independent) {
      const lane = this.laneFor(id || this.activeId || '');
      if (!lane && windowId !== undefined) throw new Error('Panel closed during drag');
      lane?.dock(id, notify, windowId);
      return;
    }
    const floating = this.floating;
    if (windowId !== undefined && (floating?.id !== id || floating?.window.id !== windowId))
      throw new Error('Panel changed during drag');
    if (!floating) return;
    this.floating = undefined;
    if (!floating.window.isDestroyed())
      floating.window.contentView.removeChildView(floating.view);
    if (
      !this.window.isDestroyed() &&
      floating.view.webContents && !floating.view.webContents.isDestroyed()
    ) {
      attachWorkspaceView(this.window, floating.view);
      floating.view.setVisible(false);
    }
    if (!floating.window.isDestroyed()) floating.window.destroy();
    if (notify) this.publish();
  }
  dispose() {
    this.sourceSelections.clear();
    if (this.independent) { this.lanes.forEach(lane => lane.dispose()); this.lanes.clear(); this.entries.clear(); return; }
    this.captureController?.abort();
    ++this.suspensionRevision;
    this.preparingView = undefined;
    this.snapshot = undefined;
    this.dock();
    for (const entry of this.entries.values())
      if (entry.view) this.destroyView(entry.view);
    this.entries.clear();
  }
}

const hosts = new Map<BrowserWindow, SidebarPanelRegistry>();
let registered = false;
export function registerSidebarPanelWindow(window: BrowserWindow) {
  if (hosts.has(window)) return;
  const registry = new SidebarPanelRegistry(window, true);
  hosts.set(window, registry);
  window.once('closed', () => {
    registry.dispose();
    hosts.delete(window);
  });
  window.webContents.on('did-finish-load', () => registry.refresh());
  if (registered) return;
  registered = true;
  ipcMain.handle(
    'browser-sidebar-panels',
    (event, request: SidebarPanelRequest) => {
      const owner = [...hosts.keys()].find(
        (host) =>
          !host.isDestroyed() &&
          host.webContents === event.sender &&
          event.senderFrame === host.webContents.mainFrame,
      );
      if (!owner) throw new Error('Untrusted sidebar panel sender');
      const host = hosts.get(owner)!;
      if (!request || typeof request !== 'object')
        throw new Error('Invalid sidebar panel request');
      if (request.action === 'activate' && typeof request.id === 'string')
        host.activate(request.id, request.reveal !== false);
      else if (request.action === 'manage' && typeof request.id === 'string') return host.manage(request.id).then(() => host.state());
      else if (request.action === 'back' || request.action === 'forward') host.navigate(request.action === 'back' ? -1 : 1);
      else if (request.action === 'close' && (request.id === undefined || typeof request.id === 'string')) host.close(request.id);
      else if (
        request.action === 'target' &&
        (request.groupId === undefined || typeof request.groupId === 'string')
      )
        host.setTarget(request.groupId);
      else if (request.action === 'undock' && (request.id === undefined || typeof request.id === 'string')) host.undock(request.id, request.point);
      else if (request.action === 'dock' && (request.id === undefined || typeof request.id === 'string')) host.dock(request.id, true, request.windowId);
      else if (
        request.action === 'layout' &&
        typeof request.id === 'string' &&
        (request.bounds === null ||
          (request.bounds && typeof request.bounds === 'object'))
      )
        host.layout(request.id, request.bounds);
      else if (request.action !== 'list')
        throw new Error('Invalid sidebar panel request');
      return host.state();
    },
  );
}
export function sidebarPanelsFor(window: BrowserWindow) {
  const host = hosts.get(window);
  if (!host) throw new Error('This window has no sidebar panel host');
  return host;
}
/** Authentication and extension popup windows need not own a sidebar. */
export function sidebarPanelHostFor(window: BrowserWindow) {
  return hosts.get(window);
}
const overlayTokens = new WeakMap<BrowserWindow, number | undefined>();
const requestedSuspensions = new WeakMap<BrowserWindow, boolean>();
export function refreshSidebarPanelVisibility(window: BrowserWindow) {
  void hosts.get(window)?.setSuspended(requestedSuspensions.get(window) === true || isWebsiteFullscreen(window));
}
export function suspendSidebarPanels(
  window: BrowserWindow,
  suspended: boolean,
  token?: number,
) {
  overlayTokens.set(window, token);
  requestedSuspensions.set(window, suspended);
  const host = hosts.get(window);
  const work = host?.setSuspended(suspended || isWebsiteFullscreen(window), token !== undefined) ?? Promise.resolve();
  if (suspended && token !== undefined) void work.then(() => {
    if (!window.isDestroyed() && overlayTokens.get(window) === token && hosts.get(window) === host)
      return window.webContents.send('browser-native-overlay-ready', {surface:'panel', token});
    return undefined;
  });
}

export function setSidebarPanelSession(
  window: BrowserWindow,
  session?: Session,
  groupId?: string,
  sourceId?: string,
) {
  hosts.get(window)?.setSession(session, groupId, sourceId);
}
