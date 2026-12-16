import { PANEL_GAP, type PanelRect } from '../browser/panelFrame';

export interface PageDropSlot {
  /** Place in the current order, counting the dragged page when it is shown. */
  index: number;
  /** No room for another page: this one is taken over instead. */
  replaces?: string;
  /** A bar between pages, or the area a page will fill. */
  between: boolean;
  preview: PanelRect;
}

/** Where a dragged page lands among the pages on screen; null means no change. */
export function pageDropSlot(
  x: number,
  {
    pages,
    dragged,
    full,
  }: {
    pages: readonly { id?: string; rect: PanelRect }[];
    dragged: string;
    full: boolean;
  },
): PageDropSlot | null {
  if (!pages.length) return null;
  const found = pages.findIndex(
    ({ rect }) => x < rect.x + rect.width + PANEL_GAP / 2,
  );
  const hit = found < 0 ? pages.length - 1 : found;
  const { rect, id } = pages[hit];
  const after = x > rect.x + rect.width / 2;
  const index = hit + Number(after);
  if (pages.length === 1) {
    const width = (rect.width - PANEL_GAP) / 2;
    return {
      index,
      between: false,
      preview: {
        ...rect,
        x: after ? rect.x + width + PANEL_GAP : rect.x,
        width,
      },
    };
  }
  const own = pages.findIndex((page) => page.id === dragged);
  if (own >= 0 && (index === own || index === own + 1)) return null;
  if (own < 0 && full)
    return { index: hit, replaces: id, between: false, preview: { ...rect } };
  const last = pages[pages.length - 1].rect;
  const middle =
    index < pages.length
      ? pages[index].rect.x - PANEL_GAP / 2
      : last.x + last.width;
  return {
    index,
    between: true,
    preview: {
      x: Math.max(
        pages[0].rect.x,
        Math.min(last.x + last.width - 4, middle - 2),
      ),
      y: rect.y,
      width: 4,
      height: rect.height,
    },
  };
}
