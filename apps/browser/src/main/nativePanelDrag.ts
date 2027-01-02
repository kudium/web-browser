import type { BrowserWindow } from 'electron';
import type {
  PanelDropPoint,
  SidebarPanelDrag,
} from '../browser/sidebarPanels';
import { PANEL_HEADER_HEIGHT } from '../browser/panelFrame';

const mac = process.platform === 'darwin';
const controlSize = 26;
const inset = 8;
const gap = 4;
const actionsWidth = inset + 2 * controlSize + gap;
const controlTop = (PANEL_HEADER_HEIGHT - controlSize) / 2;

// Keep the native window drag surface separate from the return-to-dock grip.
export function panelGripLeft(width: number) {
  return mac ? width - actionsWidth : inset;
}

/** Only the shell owns these mouse events. The extension view has no drag IPC. */
export function trackNativePanelDrag(
  owner: BrowserWindow,
  child: BrowserWindow,
  { id, key, kind, sourceId }: SidebarPanelDrag['panel'],
) {
  const panel = { id, key, kind, sourceId };
  const windowId = child.id;
  let start: PanelDropPoint | undefined;
  let dragging = false;
  let insideChild = false;
  const send = (phase: SidebarPanelDrag['phase'], point?: PanelDropPoint) => {
    if (!owner.isDestroyed() && !owner.webContents.isDestroyed())
      owner.webContents.send('browser-sidebar-panel-drag', {
        panel,
        windowId,
        phase,
        point,
      } satisfies SidebarPanelDrag);
  };
  const cancel = () => {
    if (dragging) send('cancel');
    start = undefined;
    dragging = false;
    insideChild = false;
  };
  child.on('blur', cancel);
  child.on('closed', cancel);
  child.webContents.on('before-input-event', (event, input) => {
    if (start && input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  });
  child.webContents.on('before-mouse-event', (_event, input) => {
    const { x, y, type } = input;
    if (type === 'mouseDown') {
      cancel();
      if (
        input.button !== 'left' ||
        y < controlTop ||
        y >= controlTop + controlSize
      )
        return;
      const left = panelGripLeft(child.getContentBounds().width);
      if (x >= left && x < left + controlSize) start = { x, y };
      return;
    }
    if (!start || (type !== 'mouseMove' && type !== 'mouseUp')) return;
    if (!dragging) {
      if (type === 'mouseUp') return cancel();
      if (Math.hypot(x - start.x, y - start.y) < 6) return;
      dragging = true;
    }
    if (owner.isDestroyed() || owner.isMinimized() || !owner.isVisible())
      return cancel();
    const from = child.getContentBounds();
    const inside = x >= 0 && y >= 0 && x < from.width && y < from.height;
    if (type === 'mouseMove' && inside && insideChild) return;
    insideChild = inside;
    let point: PanelDropPoint | undefined;
    if (!inside) {
      const to = owner.getContentBounds();
      const zoom = owner.webContents.getZoomFactor();
      point = {
        x: (from.x + x - to.x) / zoom,
        y: (from.y + y - to.y) / zoom,
      };
    }
    if (type === 'mouseMove') send('move', point);
    else {
      send('drop', point);
      start = undefined;
      dragging = false;
    }
  });
}

/** Script-free title bar. The system draws the window controls. */
export function nativePanelHeader(name: string, dockURL: string) {
  const title = name.replace(
    /[&<>"']/g,
    (value) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[value]!,
  );
  return `<!doctype html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${title}</title>
<style>
:root{color-scheme:light dark}
body{margin:0;background:light-dark(#fafafa,#202023);color:light-dark(#222225,#ededee);font:13px system-ui}
header{position:relative;height:${PANEL_HEADER_HEIGHT}px;box-sizing:border-box;display:flex;align-items:center;user-select:none;-webkit-app-region:drag;box-shadow:inset 0 -1px light-dark(#0001,#fff2)}
b{flex:1;text-align:center;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;${mac ? 'margin:0 82px' : `margin:0 6px 0 ${actionsWidth + 6}px;max-width:calc(env(titlebar-area-width, 100vw - 140px) - ${actionsWidth + 12}px)`}}
nav{position:absolute;top:${controlTop}px;${mac ? 'right' : 'left'}:${inset}px;display:flex;gap:${gap}px}
span,a{display:grid;place-items:center;width:${controlSize}px;height:${controlSize}px;border-radius:6px;color:light-dark(#60616a,#b5b5bd);-webkit-app-region:no-drag}
span{cursor:grab}
span:active{cursor:grabbing}
a{cursor:pointer}
:is(span,a):hover,a:focus-visible{background:light-dark(#0000000e,#ffffff16);color:inherit}
:is(span,a):active{background:light-dark(#0002,#fff2)}
a:focus-visible{outline:2px solid currentColor;outline-offset:1px}
</style>
<header>
  <b dir="auto">${title}</b>
  <nav>
    <span title="Drag to dock"><svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">${[3, 7, 11].map((y) => `<circle cx="5" cy="${y}" r="1.15"/><circle cx="9" cy="${y}" r="1.15"/>`).join('')}</svg></span>
    <a href="${dockURL}" aria-label="Dock panel back" title="Dock panel back" draggable="false"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16M6 12h6m-3-3 3 3-3 3"/></svg></a>
  </nav>
</header>`;
}
