import { useLayoutEffect, useRef, useState } from 'react';
import { AppWindow } from 'lucide-react';
import { createPortal } from 'react-dom';
import { browser } from '../../browser/client';
import type {
  PanelDropPoint,
  SidebarPanelDrag,
} from '../../browser/sidebarPanels';
import {
  nativeSidebarPage,
  type SidebarPage,
} from '../../utils/hooks/useSidebarPages';
import type { PanelDockPosition } from '../../utils/panelDock';
import {
  panelDropSlot,
  type PanelDropColumn,
  type PanelDropSlot,
} from '../../utils/panelDropSlot';
import type { PanelDrag } from './SidebarPageLayoutContext';

type Landing = PanelDropSlot | { dock: 'float'; x: number; y: number };

/** Pointer capture distinguishes an off-window release from a cancelled drag. */
export function PanelDropLayer(props: {
  gesture: (PanelDrag & { page: SidebarPage }) | null;
  onDraggingChange: ((active: boolean) => void) | undefined;
  host: HTMLElement;
  pages: readonly SidebarPage[];
  position: (page: SidebarPage) => PanelDockPosition;
  width: (page: SidebarPage) => number;
  onDrop: (
    page: SidebarPage,
    slot: PanelDropSlot,
    dockBack?: () => void,
  ) => void;
  onNativeDock: (page: SidebarPage) => void;
  onFinish: () => void;
}) {
  const { gesture, host } = props;
  const [slot, setSlot] = useState<Landing | null>();
  const latest = useRef(props);
  latest.current = props;
  useLayoutEffect(() => {
    const column = gesture?.header.closest<HTMLElement>('[data-sidebar-page]');
    let active = false;
    let finished = false;
    let frame = 0;
    const resolve = (
      page: SidebarPage,
      point: PanelDropPoint,
    ): Landing | null => {
      if (!host.isConnected) return null;
      const { x, y } = point;
      const website = (
        host.querySelector('.browser-viewport') || host
      ).getBoundingClientRect();
      const outside =
        x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight;
      const centre =
        x > website.left + website.width / 4 &&
        x < website.right - website.width / 4 &&
        y > website.top + website.height / 4 &&
        y < website.bottom - website.height / 4;
      if (gesture?.float && (outside || centre)) {
        const bounds = host.getBoundingClientRect();
        return {
          dock: 'float',
          x: Math.max(0, Math.min(bounds.width, x - bounds.left)),
          y: Math.max(0, Math.min(bounds.height, y - bounds.top)),
        };
      }
      if (outside) return null;
      const hostRect = host.getBoundingClientRect();
      if (
        x < hostRect.left ||
        y < hostRect.top ||
        x > hostRect.right ||
        y > hostRect.bottom
      )
        return null;
      const style = getComputedStyle(host);
      const height = (name: string) =>
        parseFloat(style.getPropertyValue(name)) || 320;
      const columns = latest.current.pages.flatMap<PanelDropColumn>((id) => {
        const column = host.querySelector<HTMLElement>(
          `[data-sidebar-page="${id}"]:not([hidden])`,
        );
        if (!column) return [];
        const rect = column.getBoundingClientRect();
        // Only the part inside a scrolled area can be aimed at.
        const area = column.closest('.ai-sidebar')?.getBoundingClientRect();
        const left = Math.max(rect.left, area?.left ?? rect.left);
        const right = Math.min(rect.right, area?.right ?? rect.right);
        if (right < left) return [];
        const { top, bottom } = rect;
        return [
          {
            id,
            dock: latest.current.position(id),
            rect: { left, right, top, bottom },
          },
        ];
      });
      return panelDropSlot(point, {
        dragged: page,
        columns,
        website,
        width: latest.current.width(page),
        rowHeights: {
          top: height('--panel-top-height'),
          bottom: height('--panel-bottom-height'),
        },
      });
    };
    let pending: PanelDropPoint | null = null;
    const clear = () => {
      if (!active) return;
      active = false;
      cancelAnimationFrame(frame);
      frame = 0;
      setSlot(undefined);
      host.classList.remove('sidebar-panel-drop-host');
      column?.removeAttribute('data-panel-dragging');
      latest.current.onDraggingChange?.(false);
    };
    const preview = (page: SidebarPage, point: PanelDropPoint | null) => {
      // Keep the owner live until a returning pointer can actually reach it.
      if (
        (!gesture || gesture.dockBack) &&
        (!point ||
          point.x < 0 ||
          point.y < 0 ||
          point.x >= window.innerWidth ||
          point.y >= window.innerHeight)
      ) {
        clear();
        return;
      }
      if (!active) {
        active = true;
        setSlot(null);
        host.classList.add('sidebar-panel-drop-host');
        column?.setAttribute('data-panel-dragging', 'true');
        latest.current.onDraggingChange?.(true);
      }
      pending = point;
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          setSlot(pending && resolve(page, pending));
        });
    };
    if (!gesture) {
      // Native extension content stays in its WebContentsView. Only its trusted
      // shell can send a drag to this owner, which resolves the same slots.
      let returning: { windowId: number; page: SidebarPage } | undefined;
      const stop = browser.onSidebarPanelDrag?.((drag: SidebarPanelDrag) => {
        const { panel, windowId, phase, point } = drag;
        if (phase === 'move') {
          if (returning?.windowId !== windowId) {
            clear();
            returning = { windowId, page: nativeSidebarPage(panel) };
          }
          preview(returning.page, point ?? null);
          return;
        }
        if (returning?.windowId !== windowId) return;
        const { page } = returning;
        returning = undefined;
        const landing = phase === 'drop' && point && resolve(page, point);
        clear();
        if (!landing || landing.dock === 'float') return;
        void browser
          .sidebarPanels({ action: 'dock', id: panel.id, windowId })
          .then(() => {
            if (!host.isConnected) return;
            latest.current.onDrop(page, landing, () =>
              latest.current.onNativeDock(page),
            );
            return undefined;
          })
          .catch(() => {
            /* The dragged window closed or was replaced. */
          });
      });
      return () => {
        stop?.();
        clear();
      };
    }
    const { header, page, pointerId, startX, startY, float, dockBack } =
      gesture;
    const source = header.ownerDocument.defaultView;
    if (!source) {
      latest.current.onFinish();
      return undefined;
    }
    // The portal keeps the opener’s React tree, but its pointer belongs to the child.
    const location = (event: PointerEvent) => {
      const { clientX: x, clientY: y } = event;
      if (!dockBack) return { x, y };
      if (x >= 0 && y >= 0 && x < source.innerWidth && y < source.innerHeight)
        return null;
      return {
        x: event.screenX - window.screenX,
        y:
          event.screenY -
          window.screenY -
          (window.outerHeight - window.innerHeight),
      };
    };
    let moved = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clear();
      latest.current.onFinish();
    };
    const cancel = (event: PointerEvent) => {
      if (event.pointerId === pointerId) finish();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (moved) {
        event.preventDefault();
        event.stopPropagation();
      }
      finish();
    };
    const move = (event: PointerEvent) => {
      if (finished || event.pointerId !== pointerId) return;
      if (
        !moved &&
        Math.hypot(event.clientX - startX, event.clientY - startY) < 6
      )
        return;
      moved = true;
      preview(page, location(event));
    };
    const release = (event: PointerEvent) => {
      if (finished || event.pointerId !== pointerId) return;
      const end = location(event);
      const landing =
        moved &&
        header.isConnected &&
        !header.closest('[hidden]') &&
        header.ownerDocument.defaultView === source &&
        (dockBack || latest.current.pages.includes(page)) &&
        end &&
        resolve(page, end);
      finish();
      if (!landing) return;
      if (landing.dock === 'float')
        float?.({ x: Math.round(event.screenX), y: Math.round(event.screenY) });
      else latest.current.onDrop(page, landing, dockBack);
    };
    source.addEventListener('pointermove', move, true);
    source.addEventListener('pointerup', release, true);
    source.addEventListener('pointercancel', cancel, true);
    header.addEventListener('lostpointercapture', cancel);
    source.addEventListener('keydown', escape, true);
    source.addEventListener('blur', finish);
    source.addEventListener('pagehide', finish);
    return () => {
      clear();
      source.removeEventListener('pointermove', move, true);
      source.removeEventListener('pointerup', release, true);
      source.removeEventListener('pointercancel', cancel, true);
      header.removeEventListener('lostpointercapture', cancel);
      source.removeEventListener('keydown', escape, true);
      source.removeEventListener('blur', finish);
      source.removeEventListener('pagehide', finish);
      if (
        header.ownerDocument.defaultView === source &&
        header.hasPointerCapture(pointerId)
      )
        header.releasePointerCapture(pointerId);
    };
  }, [host, gesture]);
  if (slot === undefined) return null;
  const origin = host.getBoundingClientRect();
  return createPortal(
    <div className="sidebar-panel-drop-overlay" aria-hidden="true">
      {slot?.dock === 'float' ? (
        <div
          className="panel-float-preview"
          style={{
            left: `clamp(8px, calc(${slot.x}px - var(--preview-width) / 2), calc(100% - var(--preview-width) - 8px))`,
            top: `clamp(8px, ${slot.y - 18}px, calc(100% - var(--preview-height) - 8px))`,
          }}
        >
          <span>
            <AppWindow size={24} strokeWidth={1.5} aria-hidden="true" />
            Open in window
          </span>
        </div>
      ) : (
        slot && (
          <div
            className="panel-drop-preview"
            data-dock={slot.dock}
            data-before={slot.before}
            data-between={slot.ordered || undefined}
            style={{
              left: slot.preview.left - origin.left,
              top: slot.preview.top - origin.top,
              width: slot.preview.right - slot.preview.left,
              height: slot.preview.bottom - slot.preview.top,
            }}
          />
        )
      )}
    </div>,
    host,
  );
}
