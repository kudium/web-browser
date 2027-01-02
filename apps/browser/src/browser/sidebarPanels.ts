export const RECENT_TABS_PANEL_ID = 'builtin:recent-tabs';
export const SIDEBAR_PANEL_SELECTION_KEY = 'kudium-sidebar-panel-selection';
export function rememberedBuiltinPanel() {
  try {
    const saved = localStorage.getItem(SIDEBAR_PANEL_SELECTION_KEY);
    return saved === RECENT_TABS_PANEL_ID || saved === 'devices' || saved === 'autofill';
  } catch { return false; }
}
export interface SidebarPanelInfo {
  id: string;
  title: string;
  detail?: string;
  kind: 'extension' | 'hook' | 'feature';
  key?: string;
  /** Page-owned hook panels share a stable area and follow this tab. */
  sourceId?: string;
  hookId?: string;
  canManage?: boolean;
}
export interface SidebarPanelBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** Native views must fit the window even when CSS rounding or an inset extends the slot. */
export function clipSidebarPanelBounds(
  bounds: SidebarPanelBounds,
  viewport: { width: number; height: number },
): SidebarPanelBounds | undefined {
  if (
    ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) ||
    bounds.width < 1 ||
    bounds.height < 1
  )
    return undefined;
  const x = Math.max(0, Math.round(bounds.x)),
    y = Math.max(0, Math.round(bounds.y));
  const right = Math.min(viewport.width, Math.floor(bounds.x + bounds.width));
  const bottom = Math.min(
    viewport.height,
    Math.floor(bounds.y + bounds.height),
  );
  return right > x && bottom > y
    ? { x, y, width: right - x, height: bottom - y }
    : undefined;
}
export interface SidebarPanelTarget {
  id: string;
  title: string;
  profileId: string;
}
export interface SidebarPanelState {
  panels: SidebarPanelInfo[];
  activeId?: string;
  openedPanels?: Array<{ id: string; floating?: boolean; error?: string; snapshot?: import('./contracts').BrowserSnapshot }>;
  canGoBack?: boolean;
  canGoForward?: boolean;
  openRequest: number;
  /** An automatic page update must not replace an explicit built-in selection. */
  automaticHook?: boolean;
  error?: string;
  floating?: boolean;
  targets?: SidebarPanelTarget[];
  targetGroup?: string;
  snapshot?: import('./contracts').BrowserSnapshot;
}
export interface PanelDropPoint {
  x: number;
  y: number;
}
export interface SidebarPanelDrag {
  panel: Pick<SidebarPanelInfo, 'id' | 'key' | 'kind' | 'sourceId'>;
  windowId: number;
  phase: 'move' | 'drop' | 'cancel';
  /** Owner content coordinates, absent when the pointer is still over the child. */
  point?: PanelDropPoint;
}
export type SidebarPanelRequest =
  | { action: 'list' }
  | { action: 'back' | 'forward' }
  | { action: 'manage'; id: string }
  | { action: 'activate'; id: string; reveal?: boolean }
  | { action: 'target'; groupId?: string }
  | { action: 'close'; id?: string }
  | { action: 'dock'; id?: string; windowId?: number }
  | { action: 'undock'; id?: string; point?: PanelDropPoint }
  | {
      action: 'layout';
      id: string;
      bounds: SidebarPanelBounds | null;
    };

export const EMPTY_SIDEBAR_PANELS: SidebarPanelState = {
  panels: [],
  openRequest: 0,
};
