import { screen } from 'electron';
import { PANEL_HEADER_HEIGHT } from '../browser/panelFrame';
import type { PanelDropPoint } from '../browser/sidebarPanels';

// Leave room for the wider caption controls beside the built-in page tools.
export const panelWindowMinWidth = process.platform === 'darwin' ? 320 : 400;

/** Leave the OS controls in the same row as the panel toolbar in either host. */
export const panelTitleBar =
  process.platform === 'darwin'
    ? {
        titleBarStyle: 'hiddenInset' as const,
        trafficLightPosition: { x: 12, y: 11 },
      }
    : {
        titleBarStyle: 'hidden' as const,
        titleBarOverlay: { height: PANEL_HEADER_HEIGHT },
      };

/** Both native and portal panels open with their title bar at the drop point. */
export function panelWindowBounds(
  point?: PanelDropPoint,
  width = 520,
  height = 720,
) {
  if (
    !point ||
    !Number.isSafeInteger(point.x) ||
    !Number.isSafeInteger(point.y) ||
    Math.abs(point.x) > 1e6 ||
    Math.abs(point.y) > 1e6
  )
    return undefined;
  const area = screen.getDisplayNearestPoint(point).workArea;
  const w = Math.min(width, area.width);
  const h = Math.min(height, area.height);
  return {
    width: w,
    height: h,
    x: Math.max(
      area.x,
      Math.min(area.x + area.width - w, point.x - Math.round(w / 2)),
    ),
    y: Math.max(
      area.y,
      Math.min(area.y + area.height - h, point.y - PANEL_HEADER_HEIGHT / 2),
    ),
  };
}

/** Read only the placement fields emitted by SidebarPanelHost for a drag. */
export function panelWindowBoundsFromFeatures(features = '') {
  if (!features.includes('kudiumdropx=')) return undefined;
  const options = new URLSearchParams(features.replace(/,\s*/g, '&'));
  const number = (name: string) => Number(options.get(name) || NaN);
  const width = number('width');
  const height = number('height');
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height))
    return undefined;
  return panelWindowBounds(
    { x: number('kudiumdropx'), y: number('kudiumdropy') },
    Math.max(panelWindowMinWidth, width),
    Math.max(360, height),
  );
}
