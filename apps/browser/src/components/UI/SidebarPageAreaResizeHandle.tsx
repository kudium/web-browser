import type { RefObject } from 'react';
import type { SidebarPage } from '../../utils/hooks/useSidebarPages';
import {
  PANEL_GAP,
  resizedSidebarPageWidths,
  sidebarAreaWidth,
  sidebarPageWidthProperty,
  type SidebarPageWidths,
} from '../../utils/hooks/useSidebarPageWidths';
import { SidebarResizeHandle } from './SidebarResizeHandle';

/**
 * The edge beside the website sizes the whole dock. The nearest panel moves
 * first and then pushes its neighbours, so columns always fill the area and
 * the website keeps its minimum instead of the panels scrolling sideways.
 */
export function SidebarPageAreaResizeHandle({
  pages,
  widths,
  maxAreaWidth,
  target,
  onChange,
  onResizingChange,
  side = 'right',
}: {
  /** Open pages from the website edge of a right dock, in visual order. */
  pages: readonly SidebarPage[];
  /** Displayed widths, already fitted to the area. */
  widths: SidebarPageWidths;
  maxAreaWidth: number;
  target: RefObject<HTMLElement | null>;
  onChange: (widths: SidebarPageWidths) => void;
  onResizingChange: (resizing: boolean) => void;
  side?: 'left' | 'right';
}) {
  const nearest = side === 'left' ? [...pages].reverse() : pages;
  const total = sidebarAreaWidth(pages, widths);
  const gaps = Math.max(0, pages.length - 1) * PANEL_GAP;
  const minimum = Math.min(total, pages.length * 240 + gaps);
  const maximum = Math.max(
    minimum,
    Math.min(maxAreaWidth, pages.length * 1200 + gaps),
  );
  const property = `--${side}-panels-width`;
  const resized = (area: number) =>
    resizedSidebarPageWidths(nearest, widths, area - total);
  return (
    <SidebarResizeHandle
      side={side}
      label={side === 'left' ? 'Resize left panels' : 'Resize panel'}
      width={total}
      minWidth={minimum}
      maxWidth={maximum}
      resetWidth={total - (widths[nearest[0]] ?? 368) + 368}
      liveResize={{ target, property }}
      onLiveChange={(area) => {
        const next = resized(area);
        pages.forEach((page) =>
          target.current?.style.setProperty(
            sidebarPageWidthProperty(page),
            `${next[page]}px`,
          ),
        );
      }}
      onChange={(area) => {
        onChange(resized(area));
        // Do not leave workspace-level overrides shadowing later saved widths.
        pages.forEach((page) =>
          target.current?.style.removeProperty(sidebarPageWidthProperty(page)),
        );
        // Write the committed area even if React's style value did not change.
        target.current?.style.setProperty(property, `${area}px`);
      }}
      onResizingChange={onResizingChange}
    />
  );
}
