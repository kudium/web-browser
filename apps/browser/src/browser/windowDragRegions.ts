export type DragRect = { left: number; top: number; width: number; height: number };

/** Empty tab-strip regions, clipped before Electron receives native hit areas. */
export function tabStripDragRegions(width: number, height: number, tabs: DragRect[]): DragRect[] {
  let regions: DragRect[] = [{ left: 0, top: 0, width, height }];
  for (const tab of tabs) {
    if (tab.left >= width || tab.top >= height || tab.left + tab.width <= 0 || tab.top + tab.height <= 0) continue;
    const next: DragRect[] = [];
    for (const region of regions) {
      const left = Math.max(region.left, tab.left);
      const right = Math.min(region.left + region.width, tab.left + tab.width);
      const top = Math.max(region.top, tab.top);
      const bottom = Math.min(region.top + region.height, tab.top + tab.height);
      if (left >= right || top >= bottom) { next.push(region); continue; }
      next.push(
        { left: region.left, top: region.top, width: region.width, height: top - region.top },
        { left: region.left, top: bottom, width: region.width, height: region.top + region.height - bottom },
        { left: region.left, top, width: left - region.left, height: bottom - top },
        { left: right, top, width: region.left + region.width - right, height: bottom - top },
      );
    }
    regions = next.filter(region => region.width > 0 && region.height > 0);
  }
  return regions.filter(region => region.width > 0 && region.height > 0);
}
