import {
  PANEL_DOCK_POSITIONS,
  isPanelRow,
  type PanelDockPosition,
} from '../../utils/panelDock';
import type { NativeMenuItem } from '../../browser/nativeUi';
import {
  SidebarPageLayoutContext,
  PANEL_DRAG_MIME,
} from './SidebarPageLayoutContext';
import { isSidebarPage } from '../../utils/hooks/useSidebarPages';
import { createPortal } from 'react-dom';
import { SidebarPageDockContext } from './SidebarPageDockContext';
import type { SidebarPageDocks } from '../../utils/hooks/useSidebarPageDocks';
import type { RefObject } from 'react';
import { SidebarResizeHandle } from './SidebarResizeHandle';
import { ASSISTANT_PANEL_NAMES } from './AssistantPanelHost';
import {
  sidebarPageWidthProperty,
  bottomSidebarPageWidths,
  fittedSidebarPageWidth,
  type SidebarPageWidths,
} from '../../utils/hooks/useSidebarPageWidths';
import { frameResizeObserver } from '../../utils/frameResizeObserver';
import {
  Children,
  useCallback,
  useEffect,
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
  children,
  selectedPage,
  activation,
  widths = {},
  defaultWidth = 368,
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
}: {
  pages?: readonly SidebarPage[];
  selectedPage?: SidebarPage;
  activation?: number;
  children: ReactNode;
  widths?: SidebarPageWidths;
  defaultWidth?: number;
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
}) {
  const root = useRef<HTMLDivElement>(null);
  const [rightTarget, setRightTarget] = useState<HTMLDivElement | null>(null);
  const setRoot = useCallback((node: HTMLDivElement | null) => {
    root.current = node;
    setRightTarget(node);
  }, []);
  const [dragging, setDragging] = useState<SidebarPage | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const dragPage = useRef<SidebarPage | null>(null);
  const dragCallback = useRef(onDraggingChange);
  dragCallback.current = onDraggingChange;
  const finishDrag = useCallback(() => {
    if (!dragPage.current) return;
    dragPage.current = null;
    setDragging(null);
    setDropTarget(null);
    dragCallback.current?.(false);
  }, []);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finishDrag();
    };
    document.addEventListener('dragend', finishDrag);
    document.addEventListener('drop', finishDrag);
    document.addEventListener('keydown', cancel);
    window.addEventListener('blur', finishDrag);
    return () => {
      document.removeEventListener('dragend', finishDrag);
      document.removeEventListener('drop', finishDrag);
      document.removeEventListener('keydown', cancel);
      window.removeEventListener('blur', finishDrag);
      if (dragPage.current) dragCallback.current?.(false);
    };
  }, [finishDrag]);
  useEffect(() => {
    if (dragPage.current && !pages?.includes(dragPage.current)) finishDrag();
  }, [pages, finishDrag]);
  const dropHost =
    rightTarget?.closest<HTMLElement>('.browser-body') ||
    rightTarget?.parentElement?.parentElement;
  useLayoutEffect(() => {
    if (!dragging || !dropHost) return undefined;
    dropHost.classList.add('sidebar-panel-drop-host');
    return () => dropHost.classList.remove('sidebar-panel-drop-host');
  }, [dragging, dropHost]);
  const droppedPage = (transfer: DataTransfer) => {
    const page = transfer.getData(PANEL_DRAG_MIME);
    return isSidebarPage(page) &&
      pages?.includes(page) &&
      page === dragPage.current
      ? page
      : null;
  };
  const [areaWidths, setAreaWidths] = useState<
    Partial<Record<PanelDockPosition, number>>
  >({});
  const position = (page: SidebarPage) => pageDocks?.[page] || dockPosition;
  const targets: Record<PanelDockPosition, HTMLElement | null | undefined> = {
    right: rightTarget,
    left: leftTarget,
    top: topTarget,
    bottom: bottomTarget,
  };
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
        : Object.fromEntries(
            group.map((page) => [
              page,
              available
                ? fittedSidebarPageWidth(page, widths, defaultWidth, available)
                : (widths[page] ?? defaultWidth),
            ]),
          ),
    );
  }
  useLayoutEffect(() => {
    const dockTargets = {
      right: root.current,
      left: leftTarget,
      top: topTarget,
      bottom: bottomTarget,
    };
    const keepSelectedVisible = () => {
      const page =
        selectedPage && pages?.includes(selectedPage)
          ? selectedPage
          : pages?.at(-1);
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
    pages,
    selectedPage,
    activation,
    dockPosition,
    pageDocks,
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
      {dragging &&
        dropHost &&
        onPageDockChange &&
        createPortal(
          <div
            className="sidebar-panel-drop-overlay"
            aria-label="Panel docking targets"
          >
            {PANEL_DOCK_POSITIONS.filter((dock) => targets[dock]).map(
              (dock) => (
                <div
                  key={dock}
                  className={`sidebar-panel-dock-target sidebar-panel-dock-${dock}`}
                  data-panel-dock-target={dock}
                  data-drop-active={dropTarget === dock || undefined}
                  onDragEnter={() => setDropTarget(dock)}
                  onDragLeave={(event) => {
                    if (event.target === event.currentTarget)
                      setDropTarget((current) =>
                        current === dock ? null : current,
                      );
                  }}
                  onDragOver={(event) => {
                    if (
                      !dragPage.current ||
                      !event.dataTransfer.types.includes(PANEL_DRAG_MIME)
                    )
                      return;
                    event.preventDefault();
                    event.stopPropagation();
                    event.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(event) => {
                    const page = droppedPage(event.dataTransfer);
                    if (!page) return;
                    event.preventDefault();
                    event.stopPropagation();
                    onPageDockChange(page, dock);
                    finishDrag();
                  }}
                >
                  <span>
                    {dock === 'top' || dock === 'bottom'
                      ? `Dock at ${dock}`
                      : `Dock on ${dock}`}
                  </span>
                </div>
              ),
            )}
          </div>,
          dropHost,
        )}

      {entries.map(({ id, host }) => {
        const groupPages = pages.filter(
          (page) => position(page) === position(id),
        );
        const nextId = groupPages[groupPages.indexOf(id) + 1];
        const groupTarget = targets[position(id)];
        const availableWidth = areaWidths[position(id)] || 1200;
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
            order={pages.indexOf(id)}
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
                        startDrag: () => {
                          dragPage.current = id;
                          setDragging(id);
                          dragCallback.current?.(true);
                        },
                        endDrag: finishDrag,
                      }
                    : null
                }
              >
                <div
                  className="sidebar-page-retained-content"
                  data-panel-drop-before={dropTarget === id || undefined}
                  onDragEnter={() => {
                    if (dragPage.current && dragPage.current !== id)
                      setDropTarget(id);
                  }}
                  onDragOver={(event) => {
                    if (
                      dragPage.current &&
                      event.dataTransfer.types.includes(PANEL_DRAG_MIME)
                    ) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                    }
                  }}
                  onDrop={(event) => {
                    const page = droppedPage(event.dataTransfer);
                    if (page && page !== id) {
                      event.preventDefault();
                      event.stopPropagation();
                      if (position(page) !== position(id))
                        onPageDockChange?.(page, position(id));
                      onReorder?.(page, id);
                      finishDrag();
                    }
                  }}
                >
                  {host}
                </div>
              </SidebarPageLayoutContext.Provider>
            </div>
            {pages.includes(id) && nextId && onWidthsChange && (
              <SidebarResizeHandle
                label={`Resize ${name(id)} and ${name(nextId)}`}
                className="sidebar-column-resize-handle"
                width={width}
                minWidth={
                  isPanelRow(position(id))
                    ? 240
                    : Math.max(240, total - Math.min(1200, availableWidth))
                }
                maxWidth={Math.min(
                  1200,
                  total - 240,
                  !isPanelRow(position(id)) ? availableWidth : 1200,
                )}
                resetWidth={Math.round(total / 2)}
                liveResize={{ target: resizeRoot, property }}
                onLiveChange={(value) =>
                  resizeRoot.current?.style.setProperty(
                    sidebarPageWidthProperty(nextId),
                    `${total - value}px`,
                  )
                }
                onChange={(value) => {
                  onWidthsChange({ [id]: value, [nextId]: total - value });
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
  order,
  target,
  fallback,
  width,
  property,
  active,
  position,
  onDock,
  children,
}: {
  order: number;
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
    (target || fallback.current)?.appendChild(container);
    focused?.focus({ preventScroll: true });
  }, [container, target, fallback, order]);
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
