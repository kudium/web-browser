import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SidebarPage } from '../../utils/hooks/useSidebarPages';
import type { PanelDockPosition } from '../../utils/panelDock';
import {
  panelDropSlot,
  type PanelDropColumn,
  type PanelDropSlot,
} from '../../utils/panelDropSlot';
import { PANEL_DRAG_MIME } from './SidebarPageLayoutContext';

/**
 * Shows where a dragged panel will land. It listens on the whole body, so any
 * point is a valid target, and keeps pointer updates out of the panels' render.
 */
export function PanelDropLayer({
  page,
  host,
  pages,
  position,
  width,
  onDrop,
  onFinish,
}: {
  page: SidebarPage;
  host: HTMLElement;
  pages: readonly SidebarPage[];
  position: (page: SidebarPage) => PanelDockPosition;
  width: number;
  onDrop: (slot: PanelDropSlot) => void;
  onFinish: () => void;
}) {
  const [slot, setSlot] = useState<PanelDropSlot | null>(null);
  const latest = useRef({ pages, position, width, onDrop, onFinish });
  latest.current = { pages, position, width, onDrop, onFinish };
  useLayoutEffect(() => {
    host.classList.add('sidebar-panel-drop-host');
    return () => host.classList.remove('sidebar-panel-drop-host');
  }, [host]);
  useEffect(() => {
    let frame = 0;
    const resolve = (point: { x: number; y: number }) => {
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
      const website = host.querySelector('.browser-viewport') || host;
      return panelDropSlot(point, {
        dragged: page,
        columns,
        website: website.getBoundingClientRect(),
        width: latest.current.width,
        rowHeights: {
          top: height('--panel-top-height'),
          bottom: height('--panel-bottom-height'),
        },
      });
    };
    const clear = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      setSlot(null);
    };
    let point = { x: 0, y: 0 };
    const over = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes(PANEL_DRAG_MIME)) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'move';
      point = { x: event.clientX, y: event.clientY };
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          setSlot(resolve(point));
        });
    };
    const drop = (event: DragEvent) => {
      if (event.dataTransfer?.getData(PANEL_DRAG_MIME) !== page) return;
      event.preventDefault();
      event.stopPropagation();
      const landing = resolve({ x: event.clientX, y: event.clientY });
      if (landing) latest.current.onDrop(landing);
      latest.current.onFinish();
    };
    const leave = (event: DragEvent) => {
      if (!host.contains(event.relatedTarget as Node | null)) clear();
    };
    // Capture keeps panel content, such as the chat composer, from taking the drop.
    host.addEventListener('dragenter', over, true);
    host.addEventListener('dragover', over, true);
    host.addEventListener('dragleave', leave);
    host.addEventListener('drop', drop, true);
    return () => {
      cancelAnimationFrame(frame);
      host.removeEventListener('dragenter', over, true);
      host.removeEventListener('dragover', over, true);
      host.removeEventListener('dragleave', leave);
      host.removeEventListener('drop', drop, true);
    };
  }, [host, page]);
  const origin = host.getBoundingClientRect();
  return createPortal(
    <div className="sidebar-panel-drop-overlay" aria-hidden="true">
      {slot && (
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
      )}
    </div>,
    host,
  );
}
