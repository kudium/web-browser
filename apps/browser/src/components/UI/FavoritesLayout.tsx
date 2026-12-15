import { CSSProperties, DragEventHandler, ReactNode, useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { browser } from '../../browser/client';
import { SidebarResizeHandle } from './SidebarResizeHandle';

const widthKey = 'kudiumbrowser-favorites-width';

/** Retain both navigation trees while changing their presentation. */
export function FavoritesLayout({ favorites, children, enabled, layout, onChange, onListMode, dropHandlers }: {
  favorites: ReactNode;
  children: ReactNode;
  enabled: boolean;
  layout: 'icons' | 'list';
  onChange: (layout: 'icons' | 'list') => Promise<void>;
  onListMode: () => void;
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
  const list = enabled && layout === 'list';
  const showMenu = async () => {
    if (!enabled || pending) return;
    try {
      const choice = await browser.nativeMenu([{ label: 'Layout', submenu: [
        { id: 'icons', label: 'Icons', type: 'checkbox', checked: layout === 'icons' },
        { id: 'list', label: 'List', type: 'checkbox', checked: layout === 'list' },
      ] }]);
      if (choice !== 'icons' && choice !== 'list') return;
      if (!current.current.enabled || current.current.layout !== layout || choice === layout) return;
      setPending(true);
      await onChange(choice);
      setError('');
    } catch (failure) { setError(String(failure)); }
    finally { setPending(false); }
  };
  return <div className="favorites-layout-container">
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
      </div>
      <SidebarResizeHandle width={width} label="Resize Favorites column" className="favorites-column-divider"
        minWidth={140} maxWidth={224} resetWidth={176}
        liveResize={{ target: root, property: '--favorites-width' }}
        onChange={next => { setWidth(next); localStorage.setItem(widthKey, String(next)); }} onResizingChange={setResizing} />
      <div className="current-space-column">{children}</div>
    </div>
  </div>;
}
