import type { WebContents } from 'electron';
import { aiPageClaim } from './aiPageClaims';

export interface PageIdleSnapshot {
  tabId: string;
  visible: boolean;
  edited: boolean;
  media: boolean;
  downloads: boolean;
  dialog: boolean;
}
export interface PageIdleState { idle: boolean; idleForMs: number; checkedAt: number; reasons: string[] }
type Entry = { read: () => PageIdleSnapshot | undefined; activityAt: number; revision: number; reloadingAt: number };
const pages = new WeakMap<WebContents, Entry>();
const pending = new WeakMap<WebContents, Map<string, { hookId: string; cancelled: boolean }>>();

/** Native events, no page-provided claims of user/AI inactivity. */
export function trackPageIdle(contents: WebContents, read: Entry['read']) {
  const existing = pages.get(contents);
  if (existing) { existing.read = read; return; }
  const entry: Entry = { read, activityAt: Date.now(), revision: 0, reloadingAt: 0 };
  pages.set(contents, entry);
  const activity = () => { entry.activityAt = Date.now(); entry.revision++; };
  const keyboard = (_event: unknown, input: { type: string }) => { if (input.type === 'keyDown') activity(); };
  const mouse = (_event: unknown, input: { type: string }) => { if (['mouseDown', 'mouseWheel'].includes(input.type)) activity(); };
  contents.on('before-input-event', keyboard);
  contents.on('before-mouse-event', mouse);
  contents.on('focus', activity);
  contents.on('blur', activity);
  contents.on('did-start-navigation', activity);
  contents.once('destroyed', () => {
    contents.removeListener('before-input-event', keyboard);
    contents.removeListener('before-mouse-event', mouse);
    contents.removeListener('focus', activity);
    contents.removeListener('blur', activity);
    contents.removeListener('did-start-navigation', activity);
    pages.delete(contents); pending.delete(contents);
  });
}

export function pageIdleOptions(input: unknown) {
  const value = input as { idleMs?: unknown; requestId?: unknown } | undefined;
  if (value && (typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['idleMs', 'requestId'].includes(key)))) throw new Error('Provide only idleMs.');
  const idleMs = value?.idleMs === undefined ? 60000 : value.idleMs;
  if (!Number.isInteger(idleMs) || Number(idleMs) < 1000 || Number(idleMs) > 1800000) throw new Error('idleMs must be an integer from 1000 to 1800000.');
  if (value?.requestId !== undefined && (typeof value.requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value.requestId))) throw new Error('Invalid idle request id.');
  return { idleMs: Number(idleMs), requestId: value?.requestId as string | undefined };
}

export function getPageIdleState(contents: WebContents, idleMs: number): PageIdleState {
  const checkedAt = Date.now();
  const entry = pages.get(contents);
  if (!entry || contents.isDestroyed()) return { idle: false, idleForMs: 0, checkedAt, reasons: ['unavailable'] };
  let snapshot: PageIdleSnapshot | undefined;
  try { snapshot = entry.read(); } catch { /* Fail closed during moves/disposal. */ }
  if (!snapshot) return { idle: false, idleForMs: 0, checkedAt, reasons: ['unavailable'] };
  const ai = aiPageClaim(snapshot.tabId);
  const reasons: string[] = [];
  if (snapshot.visible) reasons.push('visible');
  if (contents.isFocused()) reasons.push('focused');
  if (ai.busy) reasons.push('ai-active');
  if (contents.isLoading()) reasons.push('loading');
  if (snapshot.edited) reasons.push('unsaved-edits');
  if (snapshot.media || contents.isCurrentlyAudible()) reasons.push('media');
  if (snapshot.downloads) reasons.push('download');
  if (snapshot.dialog) reasons.push('dialog');
  const inactive = checkedAt - Math.max(entry.activityAt, ai.changedAt);
  if (inactive < idleMs) reasons.push('recent-activity');
  // Busy snapshots never claim a growing idle duration.
  return { idle: reasons.length === 0, idleForMs: reasons.some(reason => reason !== 'recent-activity') ? 0 : Math.max(0, inactive), checkedAt, reasons };
}

export function cancelPageIdleRequest(contents: WebContents, hookId: string, requestId: string) {
  const request = pending.get(contents)?.get(requestId);
  if (request?.hookId === hookId) request.cancelled = true;
}

// Read-only, bounded isolated-world probe. Never returns a field value.
const safeReloadProbe = `(()=>{
  const started=performance.now();
  if(document.readyState!=='complete')return 'loading';
  if(document.querySelector('[aria-busy="true"],dialog[open]'))return 'dialog';
  const controls=document.querySelectorAll('input,textarea,select,[contenteditable]');
  if(controls.length>200)return 'page-unresponsive';
  for(const field of controls){
    if(performance.now()-started>8)return 'page-unresponsive';
    if(field.isContentEditable)return 'unsaved-edits';
    if(field.type==='file'&&field.files?.length)return 'upload';
    if(field.tagName==='SELECT'&&Array.from(field.options).some(option=>option.selected!==option.defaultSelected))return 'unsaved-edits';
    if(field.type==='checkbox'||field.type==='radio'){if(field.checked!==field.defaultChecked)return 'unsaved-edits';}
    else if(field.type!=='hidden'&&'defaultValue' in field&&field.value!==field.defaultValue)return 'unsaved-edits';
  }
  if(Array.from(document.querySelectorAll('video,audio')).some(media=>!media.paused&&!media.ended))return 'media';
  return '';
})()`;

/** Recheck at dispatch, not against a previously returned idle snapshot. */
export async function reloadPageIfIdle(
  contents: WebContents, idleMs: number, requestId: string, hookId: string,
  authorized: () => boolean,
) {
  const declined = (reason: string) => ({ requested: false, reason });
  if (!authorized()) return declined('access-changed');
  const state = getPageIdleState(contents, idleMs);
  if (!state.idle) return declined(state.reasons[0]);
  const entry = pages.get(contents)!;
  if (Date.now() - entry.reloadingAt < 60000) return declined('reload-cooldown');
  const operations = pending.get(contents) || new Map();
  if (operations.size || operations.has(requestId)) return declined('busy');
  const operation = { hookId, cancelled: false };
  operations.set(requestId, operation); pending.set(contents, operations);
  const revision = entry.revision;
  const frame = contents.mainFrame;
  const url = contents.getURL();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const reason = await Promise.race([
      contents.executeJavaScriptInIsolatedWorld(1003, [{ code: safeReloadProbe }]),
      new Promise<string>(resolve => { timer = setTimeout(() => resolve('page-unresponsive'), 100); }),
    ]);
    if (operation.cancelled) return declined('cancelled');
    if (!authorized() || contents.isDestroyed() || contents.mainFrame !== frame || contents.getURL() !== url) return declined('access-changed');
    if (reason !== '') return declined(typeof reason === 'string' ? reason : 'page-unresponsive');
    const current = getPageIdleState(contents, idleMs);
    if (!current.idle || entry.revision !== revision) return declined(current.reasons[0] || 'recent-activity');
    entry.reloadingAt = Date.now();
    // Do not bypass beforeunload, select the tab, or focus its native view.
    contents.reload();
    return { requested: true, reason: null };
  } catch { return declined('page-unresponsive'); }
  finally { clearTimeout(timer); operations.delete(requestId); }
}
