import {
  PANEL_DOCK_POSITIONS,
  isPanelRow,
  type PanelDockPosition,
} from '../../utils/panelDock';
import type { NativeMenuItem } from '../../browser/nativeUi';
import {
  SidebarPageLayoutContext,
  type PanelDrag,
} from './SidebarPageLayoutContext';
import { PanelDropLayer } from './PanelDropLayer';
import { createPortal } from 'react-dom';
import { SidebarPageDockContext } from './SidebarPageDockContext';
import type { SidebarPageDocks } from '../../utils/hooks/useSidebarPageDocks';
import type { RefObject } from 'react';
import { SidebarResizeHandle } from './SidebarResizeHandle';
import { ASSISTANT_PANEL_NAMES } from './AssistantPanelHost';
import {
  sidebarPageWidthProperty,
  bottomSidebarPageWidths,
  fittedSidebarPageWidths,
  type SidebarPageWidths,
} from '../../utils/hooks/useSidebarPageWidths';
import { frameResizeObserver } from '../../utils/frameResizeObserver';
import {
  Children,
  useCallback,
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  SidebarPage,
  SidebarLayoutMode,
} from '../../utils/hooks/useSidebarPages';

/** Keep every host keyed and mounted while arranging open pages in opening order. */
export function SidebarPageColumns({
  pages,
  tabs,
  children,
  selectedPage,
  activation,
  widths = {},
  defaultWidth = 368,
  maxAreaWidth,
  dockPosition = 'right',
  pageDocks,
  onPageDockChange,
  bottomTarget,
  leftTarget,
  topTarget,
  onWidthsChange,
  onResizingChange = () => {},
  onReorder,
  onBalance,
  onReset,
  layoutMode = 'multiple',
  onLayoutModeChange,
  onDraggingChange,
  onNativeDock,
}: {
  pages?: readonly SidebarPage[];
  tabs?: ReactNode;
  selectedPage?: SidebarPage;
  activation?: number;
  children: ReactNode;
  widths?: SidebarPageWidths;
  defaultWidth?: number;
  /** Room for one side dock; the measured area lags behind a live resize. */
  maxAreaWidth?: number;
  dockPosition?: PanelDockPosition;
  pageDocks?: SidebarPageDocks;
  onPageDockChange?: (page: SidebarPage, position: PanelDockPosition) => void;
  bottomTarget?: HTMLElement | null;
  leftTarget?: HTMLElement | null;
  topTarget?: HTMLElement | null;
  onWidthsChange?: (changes: SidebarPageWidths) => void;
  onResizingChange?: (resizing: boolean) => void;
  onReorder?: (page: SidebarPage, before?: SidebarPage) => void;
  onBalance?: (position: PanelDockPosition) => void;
  onReset?: () => void;
  layoutMode?: SidebarLayoutMode;
  onLayoutModeChange?: (mode: SidebarLayoutMode) => void;
  onDraggingChange?: (dragging: boolean) => void;
  onNativeDock?: (page: SidebarPage) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [rightTarget, setRightTarget] = useState<HTMLDivElement | null>(null);
  const setRoot = useCallback((node: HTMLDivElement | null) => {
    root.current = node;
    setRightTarget(node);
  }, []);
  const [gesture, setGesture] = useState<
    (PanelDrag & { page: SidebarPage }) | null
  >(null);
  useLayoutEffect(() => {
    if (gesture && !gesture.dockBack && !pages?.includes(gesture.page))
      setGesture(null);
  }, [pages, gesture]);
  const dropHost =
    rightTarget?.closest<HTMLElement>('.browser-body') ||
    rightTarget?.parentElement?.parentElement;
  const [areaWidths, setAreaWidths] = useState<
    Partial<Record<PanelDockPosition, number>>
  >({});
  const position = useCallback(
    (page: SidebarPage) => pageDocks?.[page] || dockPosition,
    [pageDocks, dockPosition],
  );
  const targets: Record<PanelDockPosition, HTMLElement | null | undefined> = {
    right: rightTarget,
    left: leftTarget,
    top: topTarget,
    bottom: bottomTarget,
  };
  // A single dock has one tab strip. Keep it outside the individual page
  // portals so switching pages preserves pointer targets, focus and scroll.
  const tabTarget =
    layoutMode === 'single' && pages?.length
      ? targets[position(pages[0])]
      : undefined;
  const displayWidths: SidebarPageWidths = { ...widths };
  for (const dock of PANEL_DOCK_POSITIONS) {
    const group = pages?.filter((page) => position(page) === dock) || [];
    if (!group.length) continue;
    const available = areaWidths[dock] || 0;
    const rowWidths = isPanelRow(dock)
      ? bottomSidebarPageWidths(group, widths, defaultWidth, available)
      : {};
    Object.assign(
      displayWidths,
      isPanelRow(dock)
        ? Object.fromEntries(
            group.map((page) => [page, rowWidths[page] ?? defaultWidth]),
          )
        : fittedSidebarPageWidths(
            group,
            widths,
            defaultWidth,
            maxAreaWidth ?? available,
          ),
    );
  }
  const scrollPages = layoutMode === 'multiple' ? pages : undefined;
  const scrollPage = scrollPages && selectedPage;
  const scrollActivation = scrollPages && activation;
  useLayoutEffect(() => {
    const dockTargets = {
      right: root.current,
      left: leftTarget,
      top: topTarget,
      bottom: bottomTarget,
    };
    const keepSelectedVisible = () => {
      const page =
        scrollPage && scrollPages?.includes(scrollPage)
          ? scrollPage
          : scrollPages?.at(-1);
      if (!page) return;
      const group = dockTargets[position(page)] || root.current;
      const scroller = group?.parentElement;
      const column = group?.querySelector<HTMLElement>(
        `[data-sidebar-page="${page}"]:not([hidden])`,
      );
      if (!scroller || !column) return;
      const bounds = column.getBoundingClientRect(),
        area = scroller.getBoundingClientRect();
      if (bounds.width > area.width) {
        if (bounds.left !== area.left)
          scroller.scrollLeft += bounds.left - area.left;
      } else if (bounds.right > area.right)
        scroller.scrollLeft += bounds.right - area.right;
      else if (bounds.left < area.left)
        scroller.scrollLeft -= area.left - bounds.left;
    };
    const resized = () => {
      const next = Object.fromEntries(
        PANEL_DOCK_POSITIONS.map((dock) => [
          dock,
          dockTargets[dock]?.parentElement?.clientWidth || 0,
        ]),
      );
      setAreaWidths((previous) =>
        PANEL_DOCK_POSITIONS.every((dock) => previous[dock] === next[dock])
          ? previous
          : next,
      );
      keepSelectedVisible();
    };
    resized();
    const observer = frameResizeObserver(resized);
    const scrollers = new Set(
      Object.values(dockTargets)
        .map((target) => target?.parentElement)
        .filter(Boolean),
    );
    scrollers.forEach((scroller) => observer.observe(scroller!));
    return () => observer.disconnect();
  }, [
    scrollPages,
    scrollPage,
    scrollActivation,
    position,
    bottomTarget,
    leftTarget,
    topTarget,
  ]);
  if (!pages) return <>{children}</>;
  const hosts = Children.toArray(children).filter(
    isValidElement<{ panel?: SidebarPage }>,
  );
  const entries = hosts.map((host) => ({
    id: host.props.panel || ('panels' as SidebarPage),
    host,
  }));
  entries.sort((left, right) => {
    const index = (id: SidebarPage) =>
      pages.includes(id) ? pages.indexOf(id) : pages.length;
    return index(left.id) - index(right.id);
  });
  return (
    <div className="sidebar-page-columns" ref={setRoot}>
      {tabs && tabTarget && createPortal(tabs, tabTarget)}
      {dropHost && (
        <PanelDropLayer
          gesture={gesture}
          onDraggingChange={onDraggingChange}
          host={dropHost}
          pages={pages}
          position={position}
          width={(page) => displayWidths[page] ?? defaultWidth}
          onNativeDock={(page) => onNativeDock?.(page)}
          onFinish={() => setGesture(null)}
          onDrop={(dragging, slot, dockBack) => {
            if (dockBack || slot.dock !== position(dragging)) {
              if (!onPageDockChange) return;
              onPageDockChange(dragging, slot.dock);
            }
            dockBack?.();
            if (slot.ordered) onReorder?.(dragging, slot.before);
          }}
        />
      )}
      {entries.map(({ id, host }) => {
        const groupPages = pages.filter(
          (page) => position(page) === position(id),
        );
        const nextId = groupPages[groupPages.indexOf(id) + 1];
        const groupTarget = targets[position(id)];
        const resizeRoot = groupTarget ? { current: groupTarget } : root;
        const width = displayWidths[id] ?? defaultWidth;
        const nextWidth = nextId ? (displayWidths[nextId] ?? defaultWidth) : 0;
        const total = width + nextWidth;
        const name = (page: SidebarPage) =>
          page === 'panels'
            ? 'Panels'
            : page.startsWith('native-')
              ? 'Panel'
              : ASSISTANT_PANEL_NAMES[
                  page as keyof typeof ASSISTANT_PANEL_NAMES
                ];
        const property = sidebarPageWidthProperty(id);
        const index = groupPages.indexOf(id);
        const move = (direction: -1 | 1) => {
          if (
            !onReorder ||
            index + direction < 0 ||
            index + direction >= groupPages.length
          )
            return;
          onReorder(
            id,
            direction === -1 ? groupPages[index - 1] : groupPages[index + 2],
          );
        };
        const items = (): NativeMenuItem[] => [
          ...(onLayoutModeChange
            ? [
                {
                  label: 'Panel layout',
                  submenu: [
                    {
                      id: 'single',
                      label: 'Single panel',
                      type: 'checkbox' as const,
                      checked: layoutMode === 'single',
                    },
                    {
                      id: 'multiple',
                      label: 'Multiple panels',
                      type: 'checkbox' as const,
                      checked: layoutMode === 'multiple',
                    },
                  ],
                },
                { type: 'separator' as const },
              ]
            : []),
          { id: 'previous', label: 'Move panel left', enabled: index > 0 },
          {
            id: 'next',
            label: 'Move panel right',
            enabled: index < groupPages.length - 1,
          },
          { id: 'balance', label: 'Balance panel widths' },
          { id: 'reset', label: 'Reset panel layout' },
        ];
        const select = (choice: string) => {
          if (choice === 'single' || choice === 'multiple')
            onLayoutModeChange?.(choice);
          if (choice === 'previous') move(-1);
          if (choice === 'next') move(1);
          if (choice === 'balance') onBalance?.(position(id));
          if (choice === 'reset') onReset?.();
        };
        return (
          <RetainedColumn
            key={id}
            page={id}
            sequence={layoutMode === 'single' ? '' : groupPages.join(' ')}
            target={groupTarget || rightTarget}
            fallback={root}
            width={width}
            property={property}
            active={pages.includes(id)}
            position={position(id)}
            onDock={
              onPageDockChange
                ? (value) => onPageDockChange(id, value)
                : undefined
            }
          >
            <div
              className="sidebar-page-column"
              data-sidebar-page={id}
              data-hook-panel-surface={id}
              hidden={!pages.includes(id)}
            >
              <SidebarPageLayoutContext.Provider
                value={
                  onReorder || onPageDockChange
                    ? {
                        page: id,
                        items,
                        select,
                        move,
                        startDrag: (drag) => setGesture({ ...drag, page: id }),
                      }
                    : null
                }
              >
                <div className="sidebar-page-retained-content">{host}</div>
              </SidebarPageLayoutContext.Provider>
            </div>
            {pages.includes(id) && nextId && onWidthsChange && (
              <SidebarResizeHandle
                label={`Resize ${name(id)} and ${name(nextId)}`}
                className="sidebar-column-resize-handle"
                width={width}
                minWidth={
                  isPanelRow(position(id)) ? 240 : Math.max(240, total - 1200)
                }
                maxWidth={Math.min(1200, total - 240)}
                resetWidth={Math.round(total / 2)}
                liveResize={{ target: resizeRoot, property }}
                onLiveChange={(value) =>
                  resizeRoot.current?.style.setProperty(
                    sidebarPageWidthProperty(nextId),
                    `${total - value}px`,
                  )
                }
                onChange={(value) => {
                  // Columns shown smaller than preferred keep the size seen here.
                  const fitted = isPanelRow(position(id))
                    ? []
                    : groupPages.filter(
                        (page) =>
                          displayWidths[page] !==
                          (widths[page] ?? defaultWidth),
                      );
                  onWidthsChange({
                    ...Object.fromEntries(
                      fitted.map((page) => [page, displayWidths[page]]),
                    ),
                    [id]: value,
                    [nextId]: total - value,
                  });
                  // React's committed widths become the source after the drag.
                  if (!isPanelRow(position(id))) {
                    resizeRoot.current?.style.removeProperty(property);
                    resizeRoot.current?.style.removeProperty(
                      sidebarPageWidthProperty(nextId),
                    );
                  }
                }}
                onResizingChange={onResizingChange}
              />
            )}
          </RetainedColumn>
        );
      })}
    </div>
  );
}

/** Moving the same portal container preserves editors and native slot identity. */
function RetainedColumn({
  page,
  sequence,
  target,
  fallback,
  width,
  property,
  active,
  position,
  onDock,
  children,
}: {
  page: SidebarPage;
  /** Pages sharing this area, in order. Columns place themselves first to last. */
  sequence: string;
  target?: HTMLElement | null;
  fallback: RefObject<HTMLDivElement | null>;
  width: number;
  property: string;
  active: boolean;
  position: PanelDockPosition;
  onDock?: (position: PanelDockPosition) => void;
  children: ReactNode;
}) {
  const [container] = useState(() => document.createElement('div'));
  useLayoutEffect(() => {
    const focused =
      document.activeElement instanceof HTMLElement &&
      container.contains(document.activeElement)
        ? document.activeElement
        : null;
    const area = target || fallback.current;
    if (!area) return;
    if (container.dataset.columnPage !== page)
      container.dataset.columnPage = page;
    // Only multi-column ordering requires moving already attached shells.
    if (!sequence && container.parentElement === area) return;
    const group = sequence.split(' ');
    const index = group.indexOf(page);
    const previous =
      index > 0
        ? area.querySelector(
            `:scope > [data-column-page="${group[index - 1]}"]`,
          )
        : null;
    // Moving a column resets its scrolling, so leave those already in place.
    if (index < 0) area.appendChild(container);
    else if (
      container.parentElement !== area ||
      container.previousElementSibling !== previous
    )
      area.insertBefore(
        container,
        previous ? previous.nextSibling : area.firstChild,
      );
    else return;
    focused?.focus({ preventScroll: true });
  }, [container, target, fallback, page, sequence]);
  useLayoutEffect(() => () => container.remove(), [container]);
  useLayoutEffect(() => {
    container.className = 'sidebar-page-column-shell';
    container.hidden = !active;
    container.style.width = `var(${property}, ${width}px)`;
    container.style.flexBasis = `var(${property}, ${width}px)`;
    // Bottom widths override right-dock preferences on the shared parent, so live resize remains shared.
    if (isPanelRow(position))
      (target || fallback.current)?.style.setProperty(property, `${width}px`);
    else (target || fallback.current)?.style.removeProperty(property);
  }, [container, active, width, property, position, target, fallback]);
  return createPortal(
    <SidebarPageDockContext.Provider
      value={onDock ? { position, change: onDock } : null}
    >
      {children}
    </SidebarPageDockContext.Provider>,
    container,
  );
}
