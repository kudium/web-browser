import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { isPanelDockPosition, type PanelDockPosition } from '../panelDock';
import type { SidebarLayoutMode, SidebarPage } from './useSidebarPages';
import { useSidebarPageDocks } from './useSidebarPageDocks';
import {
  useSidebarPageWidths,
  type SidebarPageWidths,
} from './useSidebarPageWidths';
import { usePanelDockHeight } from './usePanelDockHeight';

type SinglePanelLayout = {
  position: PanelDockPosition;
  width: number;
  height: number;
};
const key = 'kudium-single-panel-layout';

/** Single mode owns one frame; multiple mode keeps each page's saved preferences. */
export function useSidebarLayout({
  pages,
  activePage,
  layoutMode,
  defaultPosition = 'right',
  defaultWidth = 368,
}: {
  pages: readonly SidebarPage[];
  activePage: SidebarPage;
  layoutMode: SidebarLayoutMode;
  defaultPosition?: PanelDockPosition;
  defaultWidth?: number;
}) {
  const individualDocks = useSidebarPageDocks(defaultPosition);
  const individualWidths = useSidebarPageWidths();
  const top = usePanelDockHeight('top'),
    bottom = usePanelDockHeight('bottom');
  const [single, setSingle] = useState<SinglePanelLayout | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (
        isPanelDockPosition(saved?.position) &&
        Number.isFinite(saved?.width) &&
        saved.width >= 240 &&
        saved.width <= 1200 &&
        Number.isFinite(saved?.height) &&
        saved.height >= 180 &&
        saved.height <= 600
      )
        return saved;
    } catch {
      /* Optional preference. */
    }
    return null;
  });
  const framePage = pages.includes(activePage)
    ? activePage
    : pages.at(-1) || activePage;
  const seedPosition = individualDocks.position(framePage);
  const seedWidth = individualWidths.widths[framePage] ?? defaultWidth;
  const seedHeight = seedPosition === 'top' ? top.height : bottom.height;
  const frame = single || {
    position: seedPosition,
    width: seedWidth,
    height: seedHeight,
  };
  useLayoutEffect(() => {
    if (layoutMode === 'single' && pages.length && !single)
      setSingle({
        position: seedPosition,
        width: seedWidth,
        height: seedHeight,
      });
  }, [layoutMode, pages.length, single, seedPosition, seedWidth, seedHeight]);
  useEffect(() => {
    if (!single) return;
    try {
      localStorage.setItem(key, JSON.stringify(single));
    } catch {
      /* Optional preference. */
    }
  }, [single]);
  const shared = layoutMode === 'single';
  const docks = useMemo(
    () =>
      shared
        ? Object.fromEntries(pages.map((page) => [page, frame.position]))
        : individualDocks.docks,
    [shared, pages, frame.position, individualDocks.docks],
  );
  const widths: SidebarPageWidths = useMemo(
    () =>
      shared
        ? Object.fromEntries(pages.map((page) => [page, frame.width]))
        : individualWidths.widths,
    [shared, pages, frame.width, individualWidths.widths],
  );
  return {
    docks,
    widths,
    position: (page: SidebarPage) =>
      shared ? frame.position : individualDocks.position(page),
    changeDock: (page: SidebarPage, position: PanelDockPosition) => {
      if (shared)
        setSingle((previous) => ({ ...(previous || frame), position }));
      else individualDocks.changeDock(page, position);
    },
    changeWidths: (changes: SidebarPageWidths) => {
      if (!shared) {
        individualWidths.changeWidths(changes);
        return;
      }
      const width = changes[framePage];
      if (Number.isFinite(width))
        setSingle((previous) => ({
          ...(previous || frame),
          width: Math.round(Math.max(240, Math.min(1200, width!))),
        }));
    },
    topHeight: shared ? frame.height : top.height,
    bottomHeight: shared ? frame.height : bottom.height,
    changeHeight: (position: 'top' | 'bottom', height: number) => {
      if (!Number.isFinite(height)) return;
      height = Math.round(Math.max(180, Math.min(600, height)));
      if (shared) setSingle((previous) => ({ ...(previous || frame), height }));
      else (position === 'top' ? top : bottom).change(height);
    },
    resetLayout: () => {
      individualDocks.resetDocks();
      individualWidths.resetWidths();
      top.change(320);
      bottom.change(320);
      setSingle({ position: 'right', width: defaultWidth, height: 320 });
    },
    resetDocks: () => {
      individualDocks.resetDocks();
      setSingle((previous) =>
        previous ? { ...previous, position: 'right' } : null,
      );
    },
    resetWidths: () => {
      individualWidths.resetWidths();
      setSingle((previous) =>
        previous ? { ...previous, width: defaultWidth } : null,
      );
    },
  };
}
