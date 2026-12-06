import { isPanelDockPosition, type PanelDockPosition } from '../panelDock';
import { useCallback, useEffect, useState } from 'react';
import { isSidebarPage, type SidebarPage } from './useSidebarPages';
export type SidebarPageDocks = Partial<Record<SidebarPage, PanelDockPosition>>;
const key = 'kudium-sidebar-page-docks';
export function useSidebarPageDocks(defaultPosition: PanelDockPosition) {
  const [docks, setDocks] = useState<SidebarPageDocks>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '{}');
      return Object.fromEntries(
        Object.keys(saved || {})
          .filter(isSidebarPage)
          .filter((page) => isPanelDockPosition(saved?.[page]))
          .map((page) => [page, saved[page]]),
      );
    } catch {
      return {};
    }
  });
  const changeDock = useCallback(
    (page: SidebarPage, position: PanelDockPosition) =>
      setDocks((previous) => ({ ...previous, [page]: position })),
    [],
  );
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(docks));
    } catch {
      /* Optional layout. */
    }
  }, [docks]);
  return {
    docks,
    resetDocks: () => setDocks({}),
    changeDock,
    position: (page: SidebarPage) => docks[page] || defaultPosition,
  };
}
