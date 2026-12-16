import { isPanelRow, type PanelDockPosition } from './panelDock';
import type { SidebarPage } from './hooks/useSidebarPages';

export interface PanelRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface PanelDropColumn {
  id: SidebarPage;
  dock: PanelDockPosition;
  rect: PanelRect;
}
export interface PanelDropSlot {
  dock: PanelDockPosition;
  /** The panel it lands in front of; absent at the end of its side. */
  before?: SidebarPage;
  /** Whether that side already has panels, so order matters. */
  ordered: boolean;
  preview: PanelRect;
}

const GAP = 8;
const BAR = 4;
// DOMRect fields are not own properties, so they cannot be spread.
const edgesOf = ({ left, top, right, bottom }: PanelRect): PanelRect => ({
  left,
  top,
  right,
  bottom,
});
const centre = (rect: PanelRect) => (rect.left + rect.right) / 2;
const contains = (rect: PanelRect, x: number, y: number) =>
  x >= rect.left - GAP / 2 &&
  x <= rect.right + GAP / 2 &&
  y >= rect.top - GAP / 2 &&
  y <= rect.bottom + GAP / 2;

/**
 * Where a dragged panel would land. Over a panel, the nearer half chooses the
 * order; over the website, the nearest edge chooses the side. Null means the
 * panel would stay where it is.
 */
export function panelDropSlot(
  { x, y }: { x: number; y: number },
  {
    dragged,
    columns,
    website,
    width,
    rowHeights,
  }: {
    dragged: SidebarPage;
    /** Open panels in order, including the dragged one. */
    columns: readonly PanelDropColumn[];
    website: PanelRect;
    width: number;
    rowHeights: { top: number; bottom: number };
  },
): PanelDropSlot | null {
  const hit = columns.find(({ rect }) => contains(rect, x, y));
  if (hit?.id === dragged) return null;
  const across = (x - website.left) / (website.right - website.left || 1);
  const down = (y - website.top) / (website.bottom - website.top || 1);
  const edges: [PanelDockPosition, number][] = [
    ['left', across],
    ['right', 1 - across],
    ['top', down],
    ['bottom', 1 - down],
  ];
  const dock =
    hit?.dock ||
    edges.reduce((near, edge) => (edge[1] < near[1] ? edge : near))[0];
  const group = columns.filter((column) => column.dock === dock);
  const others = group.filter((column) => column.id !== dragged);
  let index = 0;
  if (hit) index = others.indexOf(hit) + Number(x > centre(hit.rect));
  else if (isPanelRow(dock))
    index = others.filter((column) => centre(column.rect) < x).length;
  else if (dock === 'left') index = others.length;
  if (group.findIndex((column) => column.id === dragged) === index) return null;

  const next = others[index];
  const last = others.at(-1);
  if (last) {
    const bounds = {
      left: Math.min(website.left, ...columns.map(({ rect }) => rect.left)),
      right: Math.max(website.right, ...columns.map(({ rect }) => rect.right)),
    };
    // The bar sits in the gap, or just inside the window at the outer ends.
    const middle = next ? next.rect.left - GAP / 2 : last.rect.right + GAP / 2;
    const left = Math.max(
      bounds.left,
      Math.min(bounds.right - BAR, middle - BAR / 2),
    );
    const { top, bottom } = (next || last).rect;
    return {
      dock,
      before: next?.id,
      ordered: true,
      preview: { left, right: left + BAR, top, bottom },
    };
  }
  // An empty side takes its room from the website, so the preview stays inside it.
  const preview = edgesOf(website);
  if (!isPanelRow(dock)) {
    preview.top = Math.min(website.top, ...columns.map(({ rect }) => rect.top));
    preview.bottom = Math.max(
      website.bottom,
      ...columns.map(({ rect }) => rect.bottom),
    );
  }
  const wide = Math.min(width, (website.right - website.left) * 0.75);
  const tall = (height: number) =>
    Math.min(height, (website.bottom - website.top) * 0.65);
  if (dock === 'left') preview.right = preview.left + wide;
  if (dock === 'right') preview.left = preview.right - wide;
  if (dock === 'top') preview.bottom = preview.top + tall(rowHeights.top);
  if (dock === 'bottom') preview.top = preview.bottom - tall(rowHeights.bottom);
  return { dock, ordered: false, preview };
}
