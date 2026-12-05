import {
  app,
  BrowserWindow,
  session,
  ipcMain,
  type WebPreferences,
} from 'electron';
import fs from 'fs';
import path from 'path';

import type { HookDecoration } from '../browser/hookVisuals';
import { HookDecorationView } from './hookDecorationView';
import { decorationDocument } from './hookDecorationDocument';
import { getHookTheme } from './hookTheme';
import { onAppThemeChanged } from './appTheme';
import { isWebsiteFullscreen } from './websiteFullscreen';
interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Scene {
  key: string;
  window: BrowserWindow | HookDecorationView;
  embedded: boolean;
  owner: BrowserWindow;
  bounds: Bounds;
  ready: boolean;
  visible: boolean;
  allowed: () => boolean;
  cleanup: () => void;
  lastPointer: number;
  overlayState?: unknown;
  surface: boolean;
  restored: boolean;
  layoutValid: boolean;
}
const scenes = new Map<string, Scene>(),
  failed = new Set<string>();
const surfaceAttention = new Map<string, boolean>();
let commandsRegistered = false;
function hideScene(s: Scene) {
  if (
    !s.visible ||
    s.window.isDestroyed() ||
    s.window.webContents.isDestroyed()
  )
    return;
  s.visible = false;
  s.window.webContents.send('hook-scene-event', {
    kind: 'kudium-scene',
    type: 'visibility',
    value: false,
  });
  s.window.hide();
}
/** Only the trusted workspace may resume a restored surface after user attention ends. */
export function setNativeSurfaceAttention(key: string, attention: boolean) {
  surfaceAttention.set(key, attention);
  const s = scenes.get(key);
  if (!s?.surface) return;
  if (attention) hideScene(s);
  else {
    s.restored = false;
    update(s);
  }
}
function registerCommands() {
  if (commandsRegistered) return;
  commandsRegistered = true;
  ipcMain.on('hook-scene-restore', (event) => {
    const s = [...scenes.values()].find(
      (s) => !s.window.isDestroyed() && s.window.webContents === event.sender,
    );
    if (
      !s?.surface ||
      s.restored ||
      event.senderFrame !== event.sender.mainFrame ||
      !s.allowed()
    )
      return;
    s.restored = true;
    hideScene(s);
  });
}
const partitions = new WeakMap<
  BrowserWindow,
  Array<ReturnType<typeof session.fromPartition>>
>();
let preload: string | undefined;
export function removeNativeDecoration(key: string) {
  failed.delete(key);
  surfaceAttention.delete(key);
  const s = scenes.get(key);
  if (!s) return;
  scenes.delete(key);
  s.cleanup();
  if (!s.window.isDestroyed()) s.window.destroy();
}
export function sendNativeDecorationEvent(
  key: string,
  type: string,
  value: unknown,
) {
  const s = scenes.get(key);
  if (
    !s ||
    !s.allowed() ||
    s.window.isDestroyed() ||
    s.window.webContents.isDestroyed()
  )
    return;
  // Retain only the latest sanitized overlay state, including while hidden/loading.
  if (type === 'overlay-changed') s.overlayState = value;
  if (!s.ready || !s.visible) return;
  if (type === 'pointer') {
    const now = Date.now();
    if (now - s.lastPointer < 1000 / 30) return;
    s.lastPointer = now;
  }
  s.window.webContents.send('hook-scene-event', {
    kind: 'kudium-scene',
    type,
    value,
  });
}
function validBounds(
  value: any,
  owner: BrowserWindow,
  scene: HookDecoration,
): value is Bounds {
  if (
    !value ||
    !['x', 'y', 'width', 'height'].every((k) => Number.isFinite(value[k]))
  )
    return false;
  const area = owner.getContentBounds();
  return (
    value.x >= 0 &&
    value.y >= 0 &&
    value.width >= 16 &&
    value.height >= 16 &&
    value.width <=
      (scene.surface ? Math.min(4096, area.width) : scene.size?.width || 64) &&
    value.height <=
      (scene.surface
        ? Math.min(4096, area.height)
        : scene.size?.height || 64) &&
    value.x + value.width <= area.width &&
    value.y + value.height <= area.height
  );
}
/** Separate transient renderer, denied devices, dead proxy and no outbound requests. */
export function layoutNativeDecoration(
  key: string,
  owner: BrowserWindow,
  input: HookDecoration,
  three: string,
  bounds: unknown,
  allowed: () => boolean,
) {
  registerCommands();
  let s = scenes.get(key);
  if (owner.isDestroyed() || !allowed()) {
    removeNativeDecoration(key);
    return;
  }
  if (failed.has(key)) return;
  const show =
    validBounds(bounds, owner, input) &&
    owner.isVisible() &&
    owner.isFocused() &&
    !owner.isMinimized();
  if (s) s.layoutValid = show;
  if (!show) {
    if (
      s?.visible &&
      !s.window.isDestroyed() &&
      !s.window.webContents.isDestroyed()
    ) {
      s.visible = false;
      s.window.webContents.send('hook-scene-event', {
        kind: 'kudium-scene',
        type: 'visibility',
        value: false,
      });
      s.window.hide();
    }
    return;
  }
  if (s) {
    s.bounds = bounds as Bounds;
    update(s);
    return;
  }
  if (!preload) {
    preload = path.join(app.getPath('userData'), 'hook-scene-preload.cjs');
    fs.writeFileSync(
      preload,
      `const {contextBridge,ipcRenderer}=require('electron');let restorePending=false;ipcRenderer.on('hook-scene-event',(_e,value)=>{if(value?.kind==='kudium-scene'&&value.type==='visibility'&&value.value)restorePending=false;});contextBridge.exposeInMainWorld('kudiumScene',{restore:()=>{if(restorePending)return;restorePending=true;ipcRenderer.send('hook-scene-restore');},onEvent:callback=>{const listener=(_event,value)=>callback(value);ipcRenderer.on('hook-scene-event',listener);return()=>ipcRenderer.removeListener('hook-scene-event',listener)}});`,
    );
  }
  const pool = partitions.get(owner) || [];
  const used = new Set(
    [...scenes.values()]
      .filter((s) => s.owner === owner)
      .map((s) => s.window.webContents.session),
  );
  let isolated = pool.find((s) => !used.has(s));
  if (!isolated) {
    if (pool.length >= 4) return;
    isolated = session.fromPartition(
      'hook-scene-' + owner.id + '-' + pool.length,
      { cache: false },
    );
    pool.push(isolated);
    partitions.set(owner, pool);
    isolated.setPermissionCheckHandler(() => false);
    isolated.setPermissionRequestHandler((_c, _p, answer) => answer(false));
    isolated.on('will-download', (event) => event.preventDefault());
  }
  const doc = decorationDocument(
    input,
    input.renderer === 'webgl' ? three : '',
  );
  const url = 'data:text/html;charset=utf-8,' + encodeURIComponent(doc.html);
  isolated.webRequest.onBeforeRequest((request, answer) =>
    answer({
      cancel: request.url !== url && !request.url.startsWith('data:image/'),
    }),
  );
  const preferences: WebPreferences = {
    session: isolated,
    preload,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    webSecurity: true,
    backgroundThrottling: true,
    navigateOnDragDrop: false,
  };
  const embedded = !!input.surface?.interactive;
  const window = embedded
    ? new HookDecorationView(owner, preferences)
    : new BrowserWindow({
        parent: owner,
        show: false,
        frame: false,
        transparent: true,
        hasShadow: false,
        focusable: false,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        fullscreenable: false,
        width: Math.round((bounds as Bounds).width),
        height: Math.round((bounds as Bounds).height),
        webPreferences: preferences,
      });
  if (window instanceof BrowserWindow)
    window.setIgnoreMouseEvents(true, { forward: true });
  window.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('will-redirect', (event) => event.preventDefault());
  const hide = () => {
    const current = scenes.get(key);
    if (
      current?.visible &&
      !window.isDestroyed() &&
      !window.webContents.isDestroyed()
    ) {
      current.visible = false;
      window.webContents.send('hook-scene-event', {
        kind: 'kudium-scene',
        type: 'visibility',
        value: false,
      });
      window.hide();
    }
  };
  let moveTimer: ReturnType<typeof setTimeout> | undefined;
  const move = () => {
    if (moveTimer !== undefined) return;
    moveTimer = setTimeout(() => {
      moveTimer = undefined;
      const current = scenes.get(key);
      if (current) update(current);
    }, 16);
  };
  const theme = () =>
    sendNativeDecorationEvent(key, 'theme-changed', getHookTheme(owner));
  const stopTheme = onAppThemeChanged(owner, theme);
  owner.on('blur', hide);
  owner.on('hide', hide);
  owner.on('minimize', hide);
  owner.on('move', move);
  owner.on('resize', hide);
  let closing = false;
  const cleanup = () => {
    closing = true;
    if (moveTimer !== undefined) clearTimeout(moveTimer);
    stopTheme();
    owner.removeListener('blur', hide);
    owner.removeListener('hide', hide);
    owner.removeListener('minimize', hide);
    owner.removeListener('move', move);
    owner.removeListener('resize', hide);
  };
  s = {
    key,
    window,
    embedded,
    owner,
    bounds: bounds as Bounds,
    ready: false,
    visible: false,
    allowed,
    cleanup,
    lastPointer: 0,
    surface: !!input.surface,
    restored: false,
    layoutValid: show,
  };
  scenes.set(key, s);
  const fail = () => {
    if (closing) return;
    failed.add(key);
    scenes.delete(key);
    cleanup();
    if (!window.isDestroyed()) window.destroy();
  };
  window.on('unresponsive', fail);
  window.webContents.on('render-process-gone', fail);
  window.once('closed', () => {
    if (scenes.get(key)?.window === window) scenes.delete(key);
    cleanup();
  });
  window.webContents.once('did-finish-load', () => {
    const current = scenes.get(key);
    if (!current) return;
    current.ready = true;
    update(current);
    theme();
    sendNativeDecorationEvent(key, 'space-changed', { active: true });
  });
  // Proxy must be installed before executing any user script.
  void isolated
    .setProxy({
      mode: 'fixed_servers',
      proxyRules: '127.0.0.1:9',
      proxyBypassRules: '<-loopback>',
    })
    .then(() => {
      if (!window.isDestroyed() && allowed())
        return window.webContents.loadURL(url);
      return undefined;
    })
    .catch(fail);
}
export function refreshNativeDecorationsForWindow(owner: BrowserWindow) {
  for (const scene of scenes.values()) if (scene.owner === owner) update(scene);
}
function update(s: Scene) {
  if (
    s.window.isDestroyed() ||
    s.window.webContents.isDestroyed() ||
    s.owner.isDestroyed() ||
    !s.allowed()
  ) {
    removeNativeDecoration(s.key);
    return;
  }
  if (
    isWebsiteFullscreen(s.owner) ||
    !s.layoutValid ||
    !s.owner.isVisible() ||
    !s.owner.isFocused() ||
    s.owner.isMinimized() ||
    (s.surface && (s.restored || surfaceAttention.get(s.key) !== false))
  ) {
    hideScene(s);
    return;
  }
  const owner = s.owner.getContentBounds(),
    bounds = {
      x: Math.round((s.embedded ? 0 : owner.x) + s.bounds.x),
      y: Math.round((s.embedded ? 0 : owner.y) + s.bounds.y),
      width: Math.round(s.bounds.width),
      height: Math.round(s.bounds.height),
    };
  const previous = s.window.getBounds();
  if (
    Object.keys(bounds).some(
      (k) => bounds[k as keyof Bounds] !== previous[k as keyof Bounds],
    )
  )
    s.window.setBounds(bounds, false);
  if (s.ready && !s.visible) {
    s.visible = true;
    s.window.showInactive();
    s.window.webContents.send('hook-scene-event', {
      kind: 'kudium-scene',
      type: 'visibility',
      value: true,
    });
    s.window.webContents.send('hook-scene-event', {
      kind: 'kudium-scene',
      type: 'theme-changed',
      value: getHookTheme(s.owner),
    });
    s.window.webContents.send('hook-scene-event', {
      kind: 'kudium-scene',
      type: 'space-changed',
      value: { active: true },
    });
    if (s.overlayState !== undefined)
      sendNativeDecorationEvent(s.key, 'overlay-changed', s.overlayState);
  }
}
