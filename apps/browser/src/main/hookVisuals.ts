import { BrowserWindow, ipcMain, type WebContents } from 'electron';
import { randomUUID } from 'crypto';
import { getHookTheme } from './hookTheme';
import { matchedPanel } from '../browser/workspaceAppearance';
import { getAppTheme } from './appTheme';
import {
  appearanceBackground,
  validateHookAppearance,
  validateHookDecoration,
  emptyHookVisualState,
  type HookAppearance,
  type HookDecoration,
  type HookVisualState,
} from '../browser/hookVisuals';
// Build-time bundling; no filesystem scan, CDN or compiler in the running app.
import threeBundle from '../../assets/hook-three.json';
const threeSource = threeBundle.code;
import {
  removeNativeDecoration,
  layoutNativeDecoration,
  sendNativeDecorationEvent,
  setNativeSurfaceAttention,
} from './hookNativeDecorations';

export interface VisualBinding {
  scope?: 'workspace';
  source: WebContents;
  owner: BrowserWindow;
  groupId: string;
  token: string;
  hookId: string;
  authorized: () => boolean;
}
interface Entry {
  binding: VisualBinding;
  appearance?: HookAppearance;
  decoration?: HookDecoration;
  key: string;
  url?: string;
}
const entries = new Map<string, Entry>();
const owners = new Set<BrowserWindow>();
const trustedContents = new WeakSet<WebContents>();
const listeners = new WeakMap<BrowserWindow, Set<() => void>>();
export function onHookVisualsChanged(
  owner: BrowserWindow,
  listener: () => void,
) {
  const set = listeners.get(owner) || new Set();
  set.add(listener);
  listeners.set(owner, set);
  return () => {
    set.delete(listener);
  };
}
export function hookPanelVisualStyle(owner: BrowserWindow, groupId: string) {
  const appearance = getAppTheme(owner)?.appearance;
  const frame = getHookTheme(owner).frame;
  let style = appearanceBackground(matchedPanel(appearance, frame)?.background, frame);
  for (const value of appearance?.appearances || []) {
    if (value.target === 'panels' || (typeof value.target === 'object' && value.target.panel === 'panels'))
      style = { ...style, ...appearanceBackground(value.background, frame),
        ...(value.borderColor ? { borderColor: value.borderColor } : {}),
        ...(value.borderRadius !== undefined ? { borderRadius: value.borderRadius + 'px' } : {}) };
  }
  for (const e of entries.values())
    if (
      e.binding.owner === owner &&
      (e.binding.scope === 'workspace' || e.binding.groupId === groupId) &&
      available(e) &&
      e.appearance &&
      (e.appearance.target === 'panels' ||
        (typeof e.appearance.target === 'object' &&
          e.appearance.target.panel === 'panels'))
    ) {
      style = {
        ...style,
        ...appearanceBackground(
          e.appearance.background,
          getHookTheme(owner).frame,
        ),
        ...(e.appearance.borderColor
          ? { borderColor: e.appearance.borderColor }
          : {}),
        ...(e.appearance.borderRadius !== undefined
          ? { borderRadius: e.appearance.borderRadius + 'px' }
          : {}),
      };
    }
  return style;
}
let initialized = false;

const available = (e: Entry) =>
  !e.binding.owner.isDestroyed() &&
  !e.binding.source.isDestroyed() &&
  e.binding.authorized();
export function hookVisualState(owner: BrowserWindow): HookVisualState {
  const state = emptyHookVisualState();
  state.active =
    !owner.isDestroyed() &&
    owner.isFocused() &&
    owner.isVisible() &&
    !owner.isMinimized();
  for (const e of entries.values())
    if (e.binding.owner === owner && available(e)) {
      if (e.appearance)
        state.appearances.push({
          key: e.key,
          groupId: e.binding.groupId,
          scope: e.binding.scope,
          value: e.appearance,
        });
      // Script stays in its isolated document, never in trusted renderer state.
      if (e.decoration) {
        const { script, content, ...value } = e.decoration;
        state.decorations.push({
          key: e.key,
          groupId: e.binding.groupId,
          scope: e.binding.scope,
          value,
          url: e.url,
        });
      }
    }
  return state;
}
function publish(owner: BrowserWindow) {
  if (!owner.isDestroyed() && !owner.webContents.isDestroyed()) {
    owner.webContents.send('hook-visuals-changed', hookVisualState(owner));
    listeners.get(owner)?.forEach((listener) => listener());
  }
}
function initialize() {
  if (initialized) return;
  initialized = true;
  ipcMain.handle('hook-visuals', (event, request: any) => {
    const owner = [...owners].find(
      (window) => !window.isDestroyed() && window.webContents === event.sender,
    );
    // A closing workspace can send its final empty layout after `closed`.
    // It has no remaining owner or authority; ignore its stale requests.
    if (!owner && trustedContents.has(event.sender)) return;
    if (!owner || event.senderFrame !== event.sender.mainFrame)
      throw new Error('Untrusted visual state request.');
    if (request?.action === 'layout') {
      if (!Array.isArray(request.entries) || request.entries.length > 4)
        throw new Error('Invalid decoration layout.');
      const seen = new Set<string>();
      for (const item of request.entries) {
        const entry = entries.get(item?.key);
        if (
          !entry ||
          entry.binding.owner !== owner ||
          !(
            entry.decoration?.script || entry.decoration?.renderer === 'html'
          ) ||
          !available(entry)
        )
          continue;
        seen.add(entry.key);
        layoutNativeDecoration(
          entry.key,
          owner,
          entry.decoration,
          threeSource,
          item.bounds,
          () => available(entry),
        );
      }
      for (const entry of entries.values())
        if (
          entry.binding.owner === owner &&
          (entry.decoration?.script || entry.decoration?.renderer === 'html') &&
          !seen.has(entry.key)
        )
          layoutNativeDecoration(
            entry.key,
            owner,
            entry.decoration,
            threeSource,
            null,
            () => available(entry),
          );
      return;
    }
    if (request?.action === 'event') {
      const entry = entries.get(request.key);
      if (
        !entry ||
        entry.binding.owner !== owner ||
        !available(entry) ||
        !(
          entry.decoration?.events?.includes(request.type) ||
          (request.type === 'surface-attention' && entry.decoration?.surface)
        )
      )
        return;
      if (request.type === 'surface-attention') {
        if (typeof request.value !== 'boolean')
          throw new Error('Invalid surface attention.');
        setNativeSurfaceAttention(entry.key, request.value);
        return;
      }
      if (request.type === 'pointer') {
        const p = request.value;
        if (
          !p ||
          !Number.isFinite(p.x) ||
          !Number.isFinite(p.y) ||
          p.x < 0 ||
          p.y < 0 ||
          p.x > (entry.decoration.size?.width || 64) ||
          p.y > (entry.decoration.size?.height || 64)
        )
          throw new Error('Invalid pointer event.');
        sendNativeDecorationEvent(entry.key, 'pointer', { x: p.x, y: p.y });
      }
      if (request.type === 'overlay-changed' && entry.decoration.overlay) {
        const v = request.value;
        if (
          !v ||
          typeof v.attention !== 'boolean' ||
          typeof v.concealing !== 'boolean' ||
          !Number.isFinite(v.progress) ||
          v.progress < 0 ||
          v.progress > 1 ||
          !Number.isInteger(v.step) ||
          v.step < 0 ||
          v.step > 24
        )
          throw new Error('Invalid overlay event.');
        sendNativeDecorationEvent(entry.key, 'overlay-changed', {
          attention: v.attention,
          concealing: v.concealing,
          progress: v.progress,
          step: v.step,
        });
      }
      return;
    }
    if (request?.action === 'reset') {
      for (const [key, e] of entries)
        if (e.binding.owner === owner) {
          removeNativeDecoration(key);
          entries.delete(key);
        }
      publish(owner);
      return;
    }
    if (request?.action !== undefined)
      throw new Error('Unknown visual request.');
    return hookVisualState(owner);
  });
}
export function registerHookVisualWindow(owner: BrowserWindow) {
  initialize();
  if (owners.has(owner)) return;
  owners.add(owner);
  trustedContents.add(owner.webContents);
  let active = owner.isFocused() && owner.isVisible() && !owner.isMinimized();
  const activity = () => {
    if (owner.isDestroyed()) return;
    const next = owner.isFocused() && owner.isVisible() && !owner.isMinimized();
    if (next === active) return;
    active = next;
    if ([...entries.values()].some((e) => e.binding.owner === owner))
      publish(owner);
  };
  owner.on('focus', activity);
  owner.on('blur', activity);
  owner.on('show', activity);
  owner.on('hide', activity);
  owner.on('minimize', activity);
  owner.on('restore', activity);
  owner.once('closed', () => {
    owner.removeListener('focus', activity);
    owner.removeListener('blur', activity);
    owner.removeListener('show', activity);
    owner.removeListener('hide', activity);
    owner.removeListener('minimize', activity);
    owner.removeListener('restore', activity);
    owners.delete(owner);
    for (const [key, e] of entries)
      if (e.binding.owner === owner) {
        removeNativeDecoration(key);
        entries.delete(key);
      }
  });
}
export function removeHookVisuals(
  source: WebContents,
  hookId?: string,
  kind?: 'appearance' | 'decoration',
  id?: string,
) {
  const changed = new Set<BrowserWindow>();
  for (const [key, e] of entries)
    if (
      e.binding.source === source &&
      (hookId === undefined || e.binding.hookId === hookId) &&
      (!kind || (kind === 'appearance' ? !!e.appearance : !!e.decoration)) &&
      (!id || e.decoration?.id === id)
    ) {
      removeNativeDecoration(key);
      entries.delete(key);
      changed.add(e.binding.owner);
    }
  changed.forEach(publish);
}
export function setHookVisual(
  binding: VisualBinding,
  kind: 'appearance' | 'decoration',
  input: unknown,
) {
  if (!binding.authorized())
    throw new Error('Hook permission is no longer available.');
  registerHookVisualWindow(binding.owner);
  const value =
    kind === 'appearance'
      ? validateHookAppearance(input)
      : validateHookDecoration(input);
  const key = JSON.stringify([
    binding.owner.id,
    binding.source.id,
    binding.hookId,
    kind,
    kind === 'appearance'
      ? (value as HookAppearance).target
      : (value as HookDecoration).id,
  ]);
  const previous = entries.get(key);
  const candidate: Entry = { key, binding };
  if (kind === 'appearance') {
    const v = value as HookAppearance;
    candidate.appearance = {
      ...previous?.appearance,
      ...v,
      background:
        v.background === undefined
          ? previous?.appearance?.background
          : { ...previous?.appearance?.background, ...v.background },
    };
  } else {
    candidate.decoration = value as HookDecoration;
    candidate.url =
      candidate.decoration.script || candidate.decoration.renderer === 'html'
        ? `kudium-decoration://${randomUUID()}/scene`
        : undefined;
  }
  const others = [...entries.values()].filter(
    (e) => e.key !== key && e.binding.owner === binding.owner,
  );
  if (kind === 'decoration' && others.filter((e) => e.decoration).length >= 4)
    throw new Error('A window may have at most four decorations.');
  if (
    candidate.decoration?.renderer === 'webgl' &&
    others.some((e) => e.decoration?.renderer === 'webgl')
  )
    throw new Error('A window may have only one WebGL scene.');
  if (
    (candidate.decoration?.effect ||
      candidate.decoration?.overlay ||
      candidate.decoration?.surface) &&
    others.some(
      (e) =>
        e.decoration?.effect || e.decoration?.overlay || e.decoration?.surface,
    )
  )
    throw new Error(
      'A window may have only one content overlay (including a legacy glutton).',
    );
  if (kind === 'appearance' && others.filter((e) => e.appearance).length >= 32)
    throw new Error('A window may have at most 32 appearance overrides.');
  if (
    Buffer.byteLength(
      JSON.stringify(
        [...others, candidate].map((e) => [e.appearance, e.decoration]),
      ),
    ) >
    2 * 1024 * 1024
  )
    throw new Error('Window visual assets exceed 2 MiB.');
  // Update in place; precedence follows first publication / hook execution order.
  if (previous?.decoration) removeNativeDecoration(key);
  entries.set(key, candidate);
  publish(binding.owner);
  return {
    id: kind === 'decoration' ? (value as HookDecoration).id : undefined,
  };
}
