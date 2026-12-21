import { CSSProperties, DragEventHandler, ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { browser } from '../../browser/client';
import { SidebarResizeHandle } from './SidebarResizeHandle';
import type { BrowserPreferences } from '../../browser/preferences';
import type { WidgetColumns } from './SidebarWidgets';

type Layout = BrowserPreferences['favoritesLayout'];
// Both columns fit from 400px, the same width as the stylesheet's container query.
// The gap below it stops the layout flickering while the edge is dragged.
const LIST_FROM = 400, ICONS_BELOW = 380;

const widthKey = 'kudiumbrowser-favorites-width';
const shownKey = 'kudiumbrowser-favorites-shown';
// Wait for a drag to settle so crossing the limit and returning says nothing.
const SETTLE_MS = 600;

/** Retain both navigation trees while changing their presentation. */
export function FavoritesLayout({ favorites, children, enabled, layout, onChange, onListMode, onAutoSwitch, dropHandlers, onWidgetColumns }: {
  onWidgetColumns?: (columns:WidgetColumns|null)=>void;
  favorites: ReactNode;
  children: ReactNode;
  enabled: boolean;
  layout: Layout;
  onChange: (layout: Layout) => Promise<void>;
  onListMode: () => void;
  /** Automatic settled on a different layout than the user last saw. */
  onAutoSwitch?: (shown: 'icons' | 'list') => void;
  dropHandlers: { onDragOver: DragEventHandler<HTMLDivElement>; onDrop: DragEventHandler<HTMLDivElement> };
}) {
  const [width, setWidth] = useState(() => {
    const saved = Number(localStorage.getItem(widthKey));
    return Number.isFinite(saved) && saved >= 140 ? Math.min(saved, 224) : 176;
  });
  const [resizing, setResizing] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const current = useRef({ layout, enabled });
  current.current = { layout, enabled };
  const listMode = useRef(onListMode);
  listMode.current = onListMode;
  useEffect(() => { if (enabled && layout === 'list') listMode.current(); }, [enabled, layout]);
  const root = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [roomy, setRoomy] = useState(false);
  const automatic = enabled && layout === 'auto';
  useLayoutEffect(() => {
    const element = container.current;
    if (!automatic || !element) return undefined;
    const measure = () => {
      const available = element.clientWidth;
      // A hidden sidebar has no width; keep the layout it will return to.
      if (available) setRoomy(wide => available >= (wide ? ICONS_BELOW : LIST_FROM));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [automatic]);
  const list = enabled && (layout === 'list' || (automatic && roomy));
  const leftWidgets = useRef<HTMLDivElement>(null);
  const rightWidgets = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element=container.current, left=leftWidgets.current, right=rightWidgets.current;
    if(!list||!onWidgetColumns||!element||!left||!right)return;
    let split=false;
    const update=()=>{
      // The CSS layout is authoritative, including during live resizing.
      const next=getComputedStyle(left).display!=='none';
      if(next===split)return;
      split=next;
      onWidgetColumns(next?{left,right}:null);
    };
    update();
    const observer=new ResizeObserver(update);
    observer.observe(element);
    return ()=>{observer.disconnect();if(split)onWidgetColumns(null);};
  },[list,onWidgetColumns]);
  const autoSwitch = useRef(onAutoSwitch);
  autoSwitch.current = onAutoSwitch;
  // Remembered across restarts, so only a real change is announced.
  const chosen = useRef(false), settled = useRef(false);
  useEffect(() => {
    if (!enabled) return undefined;
    const now = list ? 'list' : 'icons';
    if (layout !== 'auto') {
      chosen.current = true;
      localStorage.setItem(shownKey, now);
      return undefined;
    }
    const timer = setTimeout(() => {
      const changed = now !== (localStorage.getItem(shownKey) || 'icons');
      // Choosing Automatic is the user's own change, and a window may open narrow.
      const quiet = chosen.current || (!settled.current && now === 'icons');
      chosen.current = false; settled.current = true;
      localStorage.setItem(shownKey, now);
      if (changed && !quiet) autoSwitch.current?.(now);
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [enabled, layout, list]);
  const showMenu = async () => {
    if (!enabled || pending) return;
    try {
      const choice = await browser.nativeMenu([{ label: 'Layout', submenu: [
        { id: 'auto', label: 'Automatic', type: 'checkbox', checked: layout === 'auto' },
        { id: 'icons', label: 'Icons', type: 'checkbox', checked: layout === 'icons' },
        { id: 'list', label: 'List', type: 'checkbox', checked: layout === 'list' },
      ] }]);
      if (choice !== 'auto' && choice !== 'icons' && choice !== 'list') return;
      if (!current.current.enabled || current.current.layout !== layout || choice === layout) return;
      setPending(true);
      await onChange(choice);
      setError('');
    } catch (failure) { setError(String(failure)); }
    finally { setPending(false); }
  };
  return <div ref={container} className="favorites-layout-container">
    <div ref={root} className="favorites-space-layout" data-layout={list ? 'list' : 'icons'} data-resizing={resizing || undefined}
      style={{ '--favorites-width': `${width}px` } as CSSProperties}>
      {/* Keyboard context menu access for the empty navigation area. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions */}
      <div className="favorites-column" role="group" tabIndex={enabled ? 0 : undefined} aria-label="Favorites layout"
        onDragOverCapture={enabled ? dropHandlers.onDragOver : undefined}
        onDropCapture={enabled ? dropHandlers.onDrop : undefined}
        onContextMenu={event => {
          if ((event.target as HTMLElement).closest('button, .sidebar-app')) return;
          event.preventDefault(); event.stopPropagation(); void showMenu();
        }}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
            event.preventDefault(); event.stopPropagation(); void showMenu();
          }
        }}>
        {list && <div className="favorites-list-heading"><span>Favorites</span>
          <button type="button" className="chrome-icon-button workspace-row-action" aria-label="Favorites layout options" aria-haspopup="menu" disabled={pending} onClick={() => void showMenu()}><MoreHorizontal size={14} /></button>
        </div>}
        {favorites}
        {error && <p className="favorites-layout-error" role="alert">{error}</p>}
        {onWidgetColumns && <div ref={leftWidgets} className="widget-stack" data-column="left" />}
      </div>
      <SidebarResizeHandle width={width} label="Resize Favorites column" className="favorites-column-divider"
        minWidth={140} maxWidth={224} resetWidth={176}
        liveResize={{ target: root, property: '--favorites-width' }}
        onChange={next => { setWidth(next); localStorage.setItem(widthKey, String(next)); }} onResizingChange={setResizing} />
      <div className="current-space-column">{children}{onWidgetColumns && <div ref={rightWidgets} className="widget-stack" data-column="right" />}</div>
    </div>
  </div>;
}
