import { useEffect, useRef, type DragEvent } from 'react';

// Native drag keeps OS handoff, auto-scroll and existing data-transfer contracts.
// The slot belongs to the target's hit area, so dropping inside it uses the
// same validated onDrop handler as dropping on the row itself.
export function useReorderPresentation() {
  const current = useRef<{
    source: HTMLElement;
    size: DOMRect;
    target?: HTMLElement;
    cleanup: () => void;
  } | null>(null);

  function clear() {
    const target = current.current?.target;
    if (!target) return;
    delete target.dataset.reorderSlot;
    target.style.removeProperty('--reorder-size');
    current.current!.target = undefined;
  }
  function end() {
    clear();
    current.current?.cleanup();
    current.current = null;
  }
  useEffect(() => end, []);

  function begin(event: DragEvent, source: HTMLElement) {
    end();
    const size = source.getBoundingClientRect();
    if (!size.width || !size.height) return;
    const doc = source.ownerDocument;
    const leave = (e: globalThis.DragEvent) => {
      const target = current.current?.target;
      if (target && !e.composedPath().includes(target)) clear();
    };
    const exit = (e: globalThis.DragEvent) => {
      if (!e.relatedTarget) clear();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') end();
    };
    doc.addEventListener('dragover', leave, true);
    doc.addEventListener('dragleave', exit, true);
    doc.addEventListener('dragend', end, true);
    doc.addEventListener('keydown', escape, true);
    const cleanup = () => {
      doc.removeEventListener('dragover', leave, true);
      doc.removeEventListener('dragleave', exit, true);
      doc.removeEventListener('dragend', end, true);
      doc.removeEventListener('keydown', escape, true);
    };
    current.current = { source, size, cleanup };
    event.dataTransfer.setDragImage?.(
      source,
      Math.max(0, Math.min(size.width, event.clientX - size.left)),
      Math.max(0, Math.min(size.height, event.clientY - size.top)),
    );
  }
  function place(
    row: HTMLElement,
    side: 'before' | 'after' | 'left' | 'right',
  ) {
    const state = current.current;
    if (!state) return;
    if (state.target === row && row.dataset.reorderSlot === side) return;
    clear();
    if (row.contains(state.source) || state.source.contains(row)) return;
    state.target = row;
    const length =
      side === 'before' || side === 'after'
        ? state.size.height
        : state.size.width;
    row.style.setProperty('--reorder-size', length + 'px');
    row.dataset.reorderSlot = side;
    // A partially visible tab can be the final target in a crowded strip.
    const strip = row.closest<HTMLElement>('.horizontal-tabs');
    if (strip) {
      const viewport = strip.getBoundingClientRect();
      const bounds = row.getBoundingClientRect();
      const left = side === 'left' ? bounds.left - 4 - length : bounds.right + 4;
      if (left < viewport.left) strip.scrollLeft += left - viewport.left;
      else if (left + length > viewport.right)
        strip.scrollLeft += left + length - viewport.right;
    }
  }
  return { begin, place, end, clear };
}
