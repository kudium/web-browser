import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent,
} from 'react';
import { liftItem } from '../../utils/dragPresentation';
import { createPortal } from 'react-dom';
import { GripHorizontal } from 'lucide-react';
import { browser } from '../../browser/client';
import {
  moveWidget,
  restoreWidgets,
  widgetNames,
  widgetOrder,
  type WidgetId,
  type WidgetSide,
  type Placement,
} from '../../browser/sidebarWidgets';

export type WidgetColumns = Record<WidgetSide, HTMLDivElement> & {
  // An icon rail or a narrow column cannot hold cards. Keep saved sides intact.
  single?: WidgetSide;
};
type Target = { side: WidgetSide; before?: WidgetId };

function loadLayout(key: string) {
  try {
    return restoreWidgets(localStorage.getItem(key));
  } catch {
    return widgetOrder;
  }
}

// Each portal keeps its own permanent host. Moving the host preserves playback,
// open suggestions and update progress even when the pager switches pages.
export function SidebarWidgets({
  space,
  columns,
  items,
  onError,
}: {
  space: string;
  columns: WidgetColumns | null;
  items: Record<WidgetId, ReactNode>;
  onError: (message: string) => void;
}) {
  const storageKey = 'kudiumbrowser-sidebar-widgets:' + space;
  const [saved, setSaved] = useState(() => ({
    key: storageKey,
    order: loadLayout(storageKey),
  }));
  const order = useMemo(
    () => (saved.key === storageKey ? saved.order : loadLayout(storageKey)),
    [storageKey, saved],
  );
  const fallback = useRef<HTMLDivElement>(null);
  const [hosts] = useState(
    () =>
      new Map(
        widgetOrder.map(({ id }) => {
          const element = document.createElement('div');
          element.className = 'sidebar-widget';
          element.dataset.widget = id;
          return [id, element] as const;
        }),
      ),
  );
  const dragging = useRef<{
    id: WidgetId;
    x: number;
    y: number;
    started: boolean;
    preview?: { x: number; y: number; target: Target | null };
  } | null>(null);
  const frame = useRef<number | undefined>(undefined);
  const current = useRef({ order, columns, space });
  current.current = { order, columns, space };
  const clickBlocked = useRef(false);
  const lift = useRef<ReturnType<typeof liftItem> | null>(null);
  const [moving, setMoving] = useState<WidgetId | null>(null);
  const split = columns && !columns.single;
  function stack(side: WidgetSide) {
    return columns ? columns[columns.single ?? side] : fallback.current!;
  }
  function visible(side: WidgetSide, except?: WidgetId) {
    return order.filter(
      (entry) =>
        entry.id !== except &&
        (!split || entry.side === side) &&
        hosts.get(entry.id)!.getClientRects().length,
    );
  }
  function cancel() {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
    dragging.current = null;
    lift.current?.release();
    lift.current = null;
    setMoving(null);
  }
  useLayoutEffect(() => {
    const mounted = hosts;
    return () => {
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      lift.current?.release(false);
      lift.current = null;
      for (const element of mounted.values()) element.remove();
    };
  }, [hosts]);
  useLayoutEffect(() => {
    cancel();
    for (const { id, side } of order) {
      const host = hosts.get(id)!;
      const parent = stack(side);
      if (host.parentElement !== parent) parent.append(host);
    }
    for (const parent of new Set([stack('left'), stack('right')])) {
      let previous: HTMLElement | null = null;
      for (const entry of order) {
        const element = hosts.get(entry.id)!;
        if (element.parentElement !== parent) continue;
        const expected: Element | null = previous
          ? previous.nextElementSibling
          : parent.firstElementChild;
        if (expected !== element) parent.insertBefore(element, expected);
        previous = element;
      }
    }
  }, [order, columns, hosts, space]);
  function save(next: Placement[]) {
    setSaved({ key: storageKey, order: next });
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      onError('Could not save the widget layout on this device.');
    }
  }
  function location(id: WidgetId, x: number, y: number): Target | null {
    for (const side of split
      ? (['left', 'right'] as const)
      : (['right'] as const)) {
      const area = stack(side);
      const rect = (
        columns ? area.parentElement! : area
      ).getBoundingClientRect();
      if (
        x < rect.left ||
        x > rect.right ||
        y < rect.top - 10 ||
        y > rect.bottom + 8
      )
        continue;
      const before = visible(side, id).find((entry) => {
        const bounds = hosts.get(entry.id)!.getBoundingClientRect();
        return y < bounds.top + bounds.height / 2;
      });
      return {
        side: split ? side : order.find((item) => item.id === id)!.side,
        before: before?.id,
      };
    }
    return null;
  }
  function movePointer(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragging.current;
    if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId))
      return;
    if (!drag.started) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4)
        return;
      drag.started = true;
      clickBlocked.current = true;
      lift.current = liftItem(hosts.get(drag.id)!, drag.x, drag.y);
      setMoving(drag.id);
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (frame.current !== undefined) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      const next = location(drag.id, drag.x, drag.y);
      drag.preview = { x: drag.x, y: drag.y, target: next };
      lift.current?.place(
        next ? stack(next.side) : null,
        next?.before ? hosts.get(next.before)! : null,
      );
      lift.current?.position(drag.x, drag.y);
    });
  }
  function endPointer(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragging.current;
    if (drag?.started) {
      // Commit the visible opening even if neighbors are still animating.
      const preview = drag.preview;
      const next =
        preview && preview.x === event.clientX && preview.y === event.clientY
          ? preview.target
          : location(drag.id, event.clientX, event.clientY);
      if (next) save(moveWidget(order, drag.id, next.side, next.before));
    }
    cancel();
  }
  async function menu({ id, side }: Placement, button: HTMLButtonElement) {
    const siblings = visible(side);
    const index = siblings.findIndex((item) => item.id === id);
    const other = side === 'left' ? 'right' : 'left';
    try {
      const choice = await browser.nativeMenu([
        ...(split
          ? [{ id: 'across', label: 'Move to ' + other + ' column' }]
          : []),
        { id: 'up', label: 'Move up', enabled: index > 0 },
        {
          id: 'down',
          label: 'Move down',
          enabled: index >= 0 && index < siblings.length - 1,
        },
        { type: 'separator' },
        { id: 'reset', label: 'Reset widget layout' },
      ]);
      if (
        !button.isConnected ||
        current.current.order !== order ||
        current.current.columns !== columns ||
        current.current.space !== space
      )
        return;
      if (choice === 'reset') save(widgetOrder);
      if (choice === 'across' && split) save(moveWidget(order, id, other));
      if (choice === 'up' && index > 0)
        save(moveWidget(order, id, side, siblings[index - 1].id));
      if (choice === 'down' && index >= 0 && index < siblings.length - 1)
        save(moveWidget(order, id, side, siblings[index + 2]?.id));
    } catch {
      onError('Could not open the widget menu.');
    }
  }
  useLayoutEffect(() => {
    if (!moving) return;
    const areas = Array.from(new Set([stack('left'), stack('right')]));
    areas.forEach((el) => (el.dataset.arranging = 'true'));
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };
    window.addEventListener('keydown', escape, true);
    window.addEventListener('blur', cancel);
    return () => {
      areas.forEach((el) => delete el.dataset.arranging);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('blur', cancel);
    };
  }, [moving, columns]);
  return (
    <>
      <div className="widget-stack widget-stack-single" ref={fallback} />
      {order.map((entry) => {
        const { id } = entry;
        return createPortal(
          <>
            <button
              type="button"
              className="chrome-icon-button workspace-row-action widget-grip"
              aria-label={'Arrange ' + widgetNames[id]}
              title={
                'Drag to move ' + widgetNames[id] + ' or click for options'
              }
              aria-haspopup="menu"
              data-moving={moving === id || undefined}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                clickBlocked.current = false;
                event.stopPropagation();
                event.currentTarget.setPointerCapture(event.pointerId);
                dragging.current = {
                  id,
                  x: event.clientX,
                  y: event.clientY,
                  started: false,
                };
              }}
              onPointerMove={movePointer}
              onPointerUp={endPointer}
              onPointerCancel={cancel}
              onLostPointerCapture={cancel}
              onClick={(event) => {
                if (!clickBlocked.current || event.detail === 0)
                  void menu(entry, event.currentTarget);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void menu(entry, event.currentTarget);
              }}
            >
              <GripHorizontal size={15} />
            </button>
            {items[id]}
          </>,
          hosts.get(id)!,
          id,
        );
      })}
    </>
  );
}
