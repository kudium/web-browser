export const PANEL_DOCK_POSITIONS = ['left', 'right', 'top', 'bottom'] as const;
export type PanelDockPosition = (typeof PANEL_DOCK_POSITIONS)[number];
export const isPanelDockPosition = (
  value: unknown,
): value is PanelDockPosition =>
  PANEL_DOCK_POSITIONS.some((position) => position === value);
export const isPanelRow = (position: PanelDockPosition) =>
  position === 'top' || position === 'bottom';

/** Leave a usable webpage between occupied docks whenever the window can fit their minimums. */
export const panelDockMaxWidth = (
  bodyWidth: number,
  sideDocks: number,
  pages = 1,
) =>
  Math.max(
    240,
    Math.floor((bodyWidth - 248 * pages) / Math.max(1, sideDocks)),
  );
export const panelDockMaxHeight = (bodyHeight: number, rowDocks: number) =>
  Math.max(180, Math.floor((bodyHeight * 0.65) / Math.max(1, rowDocks)));
