import { usesNativeGlass, nativeGlassSurfaceTokens } from './nativeGlass';
import { BrowserWindow, nativeTheme } from 'electron';

export type AppToast = {
  id: string;
  title: string;
  message: string;
  type?: 'info' | 'warn' | 'success' | 'error';
  tone?: 'info' | 'success' | 'warning' | 'error';
  durationMs?: number;
  onDismiss?: () => void | Promise<void>;
  action?: { label: string; run: () => void | Promise<void> };
  actions?: { label: string; run: () => void | Promise<void> }[];
};

const toastWidth = (ownerWidth: number) => Math.min(372, Math.max(180, ownerWidth - 48));

const toastDocument = `<!doctype html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'none'">
<style>
${nativeGlassSurfaceTokens}
html, body { margin: 0; overflow: hidden; background: transparent }
body {
  --surface: #fafafa;
  --text: #202124;
  --secondary: #5e626b;
  --edge: #0000001a;
  --tint: var(--native-glass-light-tint);
  --hover: #0000000c;
  --focus: #175bd5;
  --success: #008264;
  --warning: #a56500;
  --error: #c73532;
  padding: 6px;
  font: 14px/20px system-ui, sans-serif;
}
body.dark {
  --surface: #171719;
  --text: #f5f5f7;
  --secondary: #b1b1b7;
  --edge: var(--native-glass-dark-edge);
  --tint: #18181a14;
  --hover: #ffffff14;
  --focus: #8db8ff;
  --success: #23d9a5;
  --warning: #ffbd52;
  --error: #ff7972;
}
#toast {
  position: relative;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 14px;
  padding: 12px 24px 12px 14px;
  border: 1px solid var(--edge);
  border-radius: 9px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 2px 6px #0002;
}
body.glass #toast { background: var(--tint) }
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  body.glass #toast { background: var(--surface) }
}
@media (prefers-contrast: more) {
  #toast { --secondary: var(--text); --edge: currentColor }
}
/* Let the title and action decide when to wrap, regardless of message length. */
.copy { flex: 1 1 auto; min-width: min(100%, 188px); overflow-wrap: anywhere }
#message { contain: inline-size }
.title-row { display: flex; align-items: start; gap: 8px }
#icon { display: grid; place-items: center; height: 20px; color: var(--focus) }
#icon svg {
  width: 16px; height: 16px;
  fill: none; stroke: currentColor; stroke-width: 1.75;
  stroke-linecap: round; stroke-linejoin: round;
}
body[data-tone=success] #icon { color: var(--success) }
body[data-tone=warning] #icon { color: var(--warning) }
body[data-tone=error] #icon { color: var(--error) }
#title, #message {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
#title { flex: 1 1 auto; font-weight: 500 }
#message:not(:empty) { margin-top: 2px; color: var(--secondary) }
button {
  border: 0; padding: 0;
  font: inherit; font-size: 12px; line-height: 16px; font-weight: 500;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
button:hover { background: var(--hover); color: var(--text) }
button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px }
.dismiss-all { padding: 0 5px; border-radius: 5px; font-size: 11px; line-height: 22px; margin-left: auto; color: var(--secondary) }
.toast-actions { display: flex; flex-wrap: wrap; align-items: center; max-width: 100%; gap: 6px }
.toast-actions:not(:has(button:not([hidden]))) { display: none }
.toast-actions:has(button:not([hidden]) + button:not([hidden])) { flex-basis: 100% }
.action:not([hidden]) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 28px;
  max-width: 100%;
  padding: 5px 10px;
  overflow-wrap: anywhere;
  border-radius: 8px;
  background: var(--hover);
  box-shadow: inset 0 0 0 1px var(--edge);
}
.action:hover { background: color-mix(in srgb, currentColor 12%, transparent) }
.action:first-child {
  background: #3066e6;
  color: white;
  box-shadow: inset 0 1px 2px #ffffff47, 0 1px 3px #12327c40;
}
.action:first-child:hover { background: #2359d3 }
.action:first-child:active { background: #194abd }
.dismiss {
  position: absolute; top: -5px; right: -5px;
  display: grid; place-items: center;
  width: 24px; height: 24px;
  border-radius: 50%;
  background: var(--surface);
  color: var(--secondary);
  box-shadow: 0 1px 4px #0002;
}
.dismiss:hover { color: var(--text); background: color-mix(in srgb, var(--surface), var(--text) 8%) }
.dismiss:focus-visible { outline-offset: -1px }
.countdown { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; transform: rotate(-90deg) }
.countdown circle { fill: none; stroke: currentColor; stroke-width: 1 }
.countdown .track { opacity: .12 }
.countdown .remaining { opacity: .3; stroke-dasharray: 1; stroke-dashoffset: 0; stroke-linecap: round }
body.counting .remaining { animation: toast-countdown var(--toast-duration) linear forwards }
@keyframes toast-countdown { to { stroke-dashoffset: 1 } }
@media (prefers-reduced-motion: reduce) {
  body.counting .remaining { animation-timing-function: steps(20, end) }
}
@media (max-width: 285px) {
  #toast { padding: 10px 18px 10px 10px }
  #message { -webkit-line-clamp: 3 }
}
</style>
<div id="toast" role="status" aria-live="polite">
  <div class="copy">
    <div class="title-row">
      <span id="icon" aria-hidden="true"></span>
      <div id="title"></div>
    </div>
    <div id="message"></div>
  </div>
  <div class="toast-actions">
    <button class="action" hidden></button>
    <button class="dismiss-all" hidden aria-label="Dismiss all notifications">Dismiss all</button>
  </div>
  <button class="dismiss" aria-label="Dismiss notification" title="Dismiss notification">
    <svg class="countdown" viewBox="0 0 24 24" aria-hidden="true">
      <circle class="track" cx="12" cy="12" r="11.5"/>
      <circle class="remaining" cx="12" cy="12" r="11.5" pathLength="1"/>
    </svg>
    <svg class="close-mark" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
      <path d="m3 3 6 6m0-6-6 6"/>
    </svg>
  </button>
</div>`;

type ToastEntry = { id: string; dismiss: (user?: boolean) => void; update: () => void; height: number; ready: boolean; window: BrowserWindow };
const ownerCleanup = new Map<number, () => void>();
const active = new Map<number, ToastEntry[]>();
const refresh = (owner: BrowserWindow) => active.get(owner.id)?.forEach(entry => entry.update());
const dismissAll = (owner: BrowserWindow, user = false) => [...(active.get(owner.id) || [])].forEach(entry => entry.dismiss(user));
export function dismissAppToast(id: string) {
  for (const stack of active.values()) stack.find(entry => entry.id === id)?.dismiss();
}
export function showCopyForAIToast(owner: BrowserWindow) {
  return showAppToast(owner, {
    id: 'copy-for-ai', title: 'Copied for AI',
    message: 'Paste the link into your AI chat.', type: 'success', durationMs: 3000,
  });
}
/** A small native overlay remains above WebContentsViews without hiding them. */
export async function showAppToast(owner: BrowserWindow, toast: AppToast) {
  if (owner.isDestroyed()) return;
  const actions = toast.actions || (toast.action ? [toast.action] : []);
  if (actions.length > 3 || actions.some(action => !action.label || action.label.length > 40 || typeof action.run !== 'function'))
    throw new Error('Invalid toast actions');
  const tone = toast.type === 'warn' ? 'warning' : toast.type || toast.tone || 'info';
  if (!toast.id || toast.title.length > 120 || toast.message.length > 500)
    throw new Error('Invalid toast');
  active.get(owner.id)?.find(entry => entry.id === toast.id)?.dismiss();
  const initialWidth = toastWidth(owner.getContentBounds().width);
  const window = new BrowserWindow({
    parent: owner, show: false, frame: false, transparent: true,
    resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: true,
    backgroundColor: '#00000000',
    ...(process.platform === 'darwin' && {
      vibrancy: usesNativeGlass() ? ('popover' as const) : undefined,
      visualEffectState: 'followWindow' as const,
    }),
    width: initialWidth, height: 100,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const defaultDuration = actions.length ? 10000 : 5000;
  const duration = toast.durationMs === undefined ? defaultDuration : Math.max(100, Math.min(toast.durationMs, 60000));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let started = false;
  const dismiss = (user = false) => {
    if (window.isDestroyed()) return;
    window.destroy();
    if (user && toast.onDismiss) void Promise.resolve().then(toast.onDismiss).catch(() => {});
  };
  const entry: ToastEntry = { id: toast.id, dismiss, update: () => {}, height: 100, ready: false, window };
  const entries = active.get(owner.id) || [];
  entries.push(entry);
  active.set(owner.id, entries);
  const position = () => {
    if (window.isDestroyed() || owner.isDestroyed() || !entry.ready) return;
    const bounds = owner.getContentBounds();
    const stack = active.get(owner.id) || [];
    const index = stack.indexOf(entry);
    const preceding = stack.slice(0, index);
    const offset = preceding.reduce((sum, item) => sum + item.height + 8, 0);
    const width = toastWidth(bounds.width);
    const fits = index < 3 && preceding.every(item => item.ready) &&
      (index === 0 || 52 + offset + entry.height <= bounds.height - 24);
    window.setBounds({ x: Math.round(bounds.x + bounds.width - width - 32), y: bounds.y + 52 + offset, width, height: entry.height });
    void window.webContents.executeJavaScript(`document.querySelector('.dismiss-all').hidden=${!(index === 0 && stack.length > 1)};undefined`).catch(() => {});
    if (!fits || !owner.isVisible() || owner.isMinimized()) { window.hide(); return; }
    window.showInactive();
    if (!started) {
      started = true;
      void window.webContents.executeJavaScript(`document.body.style.setProperty('--toast-duration',${JSON.stringify(`${duration}ms`)});document.body.classList.add('counting');undefined`).catch(() => {});
      timer = setTimeout(dismiss, duration);
      timer.unref();
    }
  };
  entry.update = position;
  if (!ownerCleanup.has(owner.id)) {
    const layout = () => refresh(owner);
    const hide = () => active.get(owner.id)?.forEach(item => { if (!item.window.isDestroyed()) item.window.hide(); });
    const close = () => dismissAll(owner);
    owner.on('move', layout); owner.on('resize', layout);
    owner.on('hide', hide); owner.on('minimize', hide);
    owner.on('show', layout); owner.on('restore', layout);
    owner.once('closed', close);
    ownerCleanup.set(owner.id, () => {
      owner.removeListener('move', layout); owner.removeListener('resize', layout);
      owner.removeListener('hide', hide); owner.removeListener('minimize', hide);
      owner.removeListener('show', layout); owner.removeListener('restore', layout);
      owner.removeListener('closed', close);
      ownerCleanup.delete(owner.id);
    });
  }
  window.once('closed', () => {
    clearTimeout(timer);
    const stack = active.get(owner.id);
    if (stack) {
      const index = stack.indexOf(entry);
      if (index >= 0) stack.splice(index, 1);
      if (!stack.length) { active.delete(owner.id); ownerCleanup.get(owner.id)?.(); }
      else refresh(owner);
    }
  });
  let actionUsed = false;
  window.webContents.on('console-message', (event) => {
    const reportedHeight = /^kudium-toast-height:(\d{1,5})$/.exec(event.message);
    if (reportedHeight) {
      const height = Number(reportedHeight[1]);
      if (entry.ready && height > 0 && height <= 5000 && height !== entry.height && !owner.isDestroyed() && !window.isDestroyed()) {
        entry.height = height;
        refresh(owner);
      }
      return;
    }
    if (event.message === 'kudium-toast-dismiss-all') { dismissAll(owner, true); return; }
    if (event.message === 'kudium-toast-dismiss') { dismiss(true); return; }
    const index = event.message === 'kudium-toast-action' ? 0 : /^kudium-toast-action-[0-2]$/.test(event.message) ? Number(event.message.slice(-1)) : -1;
    if (index < 0 || actionUsed || !actions[index]) return;
    actionUsed = true;
    const run = actions[index].run;
    dismiss();
    void Promise.resolve().then(run).catch(() => {});
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  try {
    await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(toastDocument)}`);
    if (window.isDestroyed() || owner.isDestroyed()) return;
    position();
    const height = await window.webContents.executeJavaScript(`(()=>{
      document.body.className=${JSON.stringify([nativeTheme.shouldUseDarkColors ? 'dark' : '', usesNativeGlass() ? 'glass' : ''].filter(Boolean).join(' '))};
      document.body.dataset.tone=${JSON.stringify(tone)};
      document.getElementById('title').textContent=${JSON.stringify(toast.title)};
      document.getElementById('message').textContent=${JSON.stringify(toast.message)};
      document.getElementById('icon').innerHTML=${JSON.stringify('<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/>' + (tone === 'success' ? '<path d="m8 12 3 3 5-6"/>' : tone === 'info' ? '<path d="M12 11v6m0-10h.01"/>' : '<path d="M12 7v6m0 3h.01"/>') + '</svg>')};
      const labels=${JSON.stringify(actions.map(action => action.label))};
      const container=document.querySelector('.toast-actions');
      const dismissAll = container.querySelector('.dismiss-all');
      for(let index=0;index<labels.length;index++){
        const button=index===0 ? container.querySelector('button') : container.insertBefore(document.createElement('button'), dismissAll);
        button.className='action';button.hidden=false;button.textContent=labels[index];
        button.addEventListener('click',()=>console.info('kudium-toast-action-'+index));
      }
      dismissAll.addEventListener('click',()=>console.info('kudium-toast-dismiss-all'));
      document.querySelector('.dismiss').addEventListener('click',()=>console.info('kudium-toast-dismiss'));
      document.addEventListener('keydown',event=>{if(event.key==='Escape')console.info('kudium-toast-dismiss')});
      const height = () => Math.ceil(document.body.getBoundingClientRect().height);
      const observer = new ResizeObserver(() => {
        for (const node of document.querySelectorAll('#title, #message')) {
          node.title = node.scrollHeight > node.clientHeight ? node.textContent : '';
        }
        console.info('kudium-toast-height:' + height());
      });
      observer.observe(document.body);
      observer.observe(document.querySelector('.copy'));
      return height();
    })()`);
    if (window.isDestroyed() || owner.isDestroyed()) return;
    entry.height = height;
    entry.ready = true;
    refresh(owner);
  } catch {
    dismiss();
  }
}
