import { useRef, useState, type DragEvent } from 'react';
import type { PanelRect } from '../../browser/panelFrame';
import { pageDropSlot, type PageDropSlot } from '../../utils/pageDropSlot';

/** Shows where a dragged tab or page will land beside the pages on screen. */
export function PageDropLayer({
  dragged,
  full,
  pages,
  onDrop,
}: {
  dragged: string;
  full: boolean;
  /** Measured when the pointer moves, in viewport coordinates. */
  pages: (area: PanelRect) => { id?: string; rect: PanelRect }[];
  onDrop: (event: DragEvent, slot: PageDropSlot | null) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState<PageDropSlot | null>(null);
  const resolve = (event: DragEvent) => {
    const area = layer.current!.getBoundingClientRect();
    return pageDropSlot(event.clientX - area.x, {
      pages: pages({ x: 0, y: 0, width: area.width, height: area.height }),
      dragged,
      full,
    });
  };
  return (
    <div
      ref={layer}
      className="split-drop-targets"
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        const next = resolve(event);
        setSlot((current) =>
          current?.index === next?.index && current?.between === next?.between
            ? current
            : next,
        );
      }}
      onDragLeave={() => setSlot(null)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDrop(event, resolve(event));
      }}
    >
      {slot && (
        <div
          className="panel-drop-preview"
          data-between={slot.between || undefined}
          data-replaces={slot.replaces}
          data-index={slot.index}
          style={{
            left: slot.preview.x,
            top: slot.preview.y,
            width: slot.preview.width,
            height: slot.preview.height,
          }}
        />
      )}
    </div>
  );
}
