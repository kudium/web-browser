import { CSSProperties, DragEventHandler, ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { spaceLayoutMenu, isSpaceLayout } from '../../browser/spaceLayout';
import type { NativeMenuItem } from '../../browser/nativeUi';
import { MoreHorizontal, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { browser } from '../../browser/client';
import { ColumnFilter } from './ColumnFilter';
import { GroupRailContext } from './GroupIcon';
import { SidebarResizeHandle } from './SidebarResizeHandle';
import type { BrowserPreferences } from '../../browser/preferences';
import type { WidgetColumns } from './SidebarWidgets';

type Layout = BrowserPreferences['favoritesLayout'];
// Both columns fit from 400px, the same width as the stylesheet's container query.
// The gap below it stops the layout flickering while the edge is dragged.
const LIST_FROM = 400, ICONS_BELOW = 380;
const MIN_WIDGET_COLUMN = 164;

const widthKey = 'kudiumbrowser-favorites-width';
const shownKey = 'kudiumbrowser-favorites-shown';
// Wait for a drag to settle so crossing the limit and returning says nothing.
const SETTLE_MS = 600;

/** Retain both navigation trees while changing their presentation. */
export function FavoritesLayout({ groupFilter, groupPanel, layoutMenu, onReset, spaceId, favorites, children, enabled, layout, onChange, onListMode, onAutoSwitch, dropHandlers, onWidgetColumns }: {
  onWidgetColumns?: (columns:WidgetColumns|null)=>void;
  groupPanel?: ReactNode;
  groupFilter?: { query: string; update: (query: string) => void };
  layoutMenu?: () => NativeMenuItem;
  onReset?: () => void;
  spaceId?: string;
  favorites: ReactNode | ((list: boolean) => ReactNode);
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
  const groups = enabled && layout === 'groups' && !!groupPanel;
  const railKey = 'kudium-group-rail:' + spaceId;
  const [rail, setRail] = useState(() => localStorage.getItem(railKey) === 'true');
  useLayoutEffect(() => setRail(localStorage.getItem(railKey) === 'true'), [railKey]);
  const current = useRef({ layout, enabled, spaceId });
  current.current = { layout, enabled, spaceId };
  const listMode = useRef(onListMode);
  listMode.current = onListMode;
  useEffect(() => { if (enabled && (layout === 'list' || layout === 'groups')) listMode.current(); }, [enabled, layout]);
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
  const list = groups || enabled && (layout === 'list' || (automatic && roomy));
  const [collapsedGroups, setCollapsedGroups] = useState(false);
  const firstColumn = useRef<HTMLDivElement>(null);
  const canFilter = groups && !collapsedGroups && !!groupFilter;
  useLayoutEffect(() => {
    if (!canFilter && groupFilter?.query) groupFilter.update('');
  }, [canFilter, groupFilter]);
  const leftWidgets = useRef<HTMLDivElement>(null);
  const rightWidgets = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = container.current, left = leftWidgets.current, right = rightWidgets.current;
    const column = firstColumn.current;
    if (!list || !element || !column || (!groups && !onWidgetColumns)) return;
    let placement: 'stacked' | 'both' | 'left' | 'right' = 'stacked';
    const update = () => {
      // Group View stays split even below the List layout's stacking threshold.
      // Only move the existing hosts when a column stops fitting compact cards.
      const leftWidth = column.clientWidth;
      if (!leftWidth) return;
      // Match the 65px container query for both automatic and manual collapse.
      if (groups) setCollapsedGroups(leftWidth <= 65);
      if (!onWidgetColumns || !left || !right) return;
      const rightWidth = right.parentElement!.clientWidth;
      if (!rightWidth) return;
      const next = !groups && getComputedStyle(left).display === 'none'
        ? 'stacked'
        : groups && Math.min(leftWidth, rightWidth) < MIN_WIDGET_COLUMN
          ? (leftWidth < rightWidth ? 'right' : 'left')
          : 'both';
      if (placement === next) return;
      placement = next;
      onWidgetColumns(next === 'stacked' ? null : {
        left, right, single: next === 'both' ? undefined : next,
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (groups) observer.observe(column);
    return () => {
      observer.disconnect();
      if (placement !== 'stacked') onWidgetColumns?.(null);
    };
  }, [list, groups, onWidgetColumns]);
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
      const result = await browser.nativeMenu([layoutMenu?.() ?? spaceLayoutMenu(layout)]);
      if (!result || !current.current.enabled || current.current.layout !== layout || current.current.spaceId !== spaceId) return;
      const choice = result.replace(/^layout:/, '');
      setPending(true);
      if (choice === 'default') onReset?.();
      else if (isSpaceLayout(choice)) await onChange(choice);
      setError('');
    } catch (failure) { setError(String(failure)); }
    finally { setPending(false); }
  };
  return <div ref={container} className="favorites-layout-container">
    <div ref={root} className="favorites-space-layout" data-layout={list ? 'list' : 'icons'} data-group-view={groups || undefined} data-rail={groups && rail || undefined} data-resizing={resizing || undefined}
      style={{ '--favorites-width': `${width}px` } as CSSProperties}>
      {/* Keyboard context menu access for the empty navigation area. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions */}
      <div ref={firstColumn} className="favorites-column" role="group" tabIndex={enabled ? 0 : undefined} aria-label={groups ? 'Groups' : 'Favorites layout'}
        onDragOverCapture={enabled && !groups ? dropHandlers.onDragOver : undefined}
        onDropCapture={enabled && !groups ? dropHandlers.onDrop : undefined}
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
        {list && <div className="favorites-list-heading"> {groups && <button type="button" className="chrome-icon-button group-rail-toggle"
            aria-label={rail ? 'Expand groups' : 'Collapse groups'} title={rail ? 'Expand groups' : 'Collapse groups'}
            onClick={() => { localStorage.setItem(railKey, String(!rail)); setRail(!rail); }}>
            {rail ? <PanelLeftOpen size={15}/> : <PanelLeftClose size={15}/>}
          </button>}
          {canFilter && groupFilter ? (
            <ColumnFilter kind="groups" title="Groups" query={groupFilter.query}
              update={value => {
                groupFilter.update(value);
                const list = firstColumn.current?.querySelector('.sidebar-apps');
                if (list) list.scrollTop = 0;
              }}
            />
          ) : <span>{groups ? 'Groups' : 'Favorites'}</span>}
          <button type="button" className="chrome-icon-button workspace-row-action" aria-label={groups ? 'Sidebar layout options' : 'Favorites layout options'} aria-haspopup="menu" disabled={pending} onClick={() => void showMenu()}><MoreHorizontal size={14} /></button>
        </div>}
        {groups ? <GroupRailContext.Provider value={collapsedGroups}>{children}</GroupRailContext.Provider>
          : typeof favorites === 'function' ? favorites(list) : favorites}
        {error && <p className="favorites-layout-error" role="alert">{error}</p>}
        {onWidgetColumns && <div ref={leftWidgets} className="widget-stack" data-column="left" />}
      </div>
      <SidebarResizeHandle width={width} label={groups ? 'Resize groups column' : 'Resize Favorites column'} className="favorites-column-divider"
        minWidth={140} maxWidth={224} resetWidth={176}
        liveResize={{ target: root, property: '--favorites-width' }}
        onChange={next => { setWidth(next); localStorage.setItem(widthKey, String(next)); }} onResizingChange={setResizing} />
      <div className="current-space-column">{groups ? groupPanel : children}{onWidgetColumns && <div ref={rightWidgets} className="widget-stack" data-column="right" />}</div>
    </div>
  </div>;
}
