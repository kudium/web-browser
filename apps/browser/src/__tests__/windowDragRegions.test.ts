import { tabStripDragRegions, type DragRect } from '../browser/windowDragRegions';

const contains = (regions: DragRect[], x: number, y: number) => regions.some(region =>
  x >= region.left && x < region.left + region.width && y >= region.top && y < region.top + region.height);

it('keeps header padding, gaps and unused tab-strip space draggable', () => {
  const regions = tabStripDragRegions(400, 104, [
    { left: 0, top: 4, width: 100, height: 96 },
    { left: 106, top: 4, width: 100, height: 96 },
  ]);
  expect(contains(regions, 50, 2)).toBe(true);
  expect(contains(regions, 103, 50)).toBe(true);
  expect(contains(regions, 300, 50)).toBe(true);
  expect(contains(regions, 50, 102)).toBe(true);
  expect(contains(regions, 50, 50)).toBe(false);
  expect(contains(regions, 150, 50)).toBe(false);
});

it('clips scrolled and partially visible tabs without touching neighboring headers', () => {
  const regions = tabStripDragRegions(200, 36, [
    { left: -120, top: 4, width: 100, height: 28 },
    { left: -30, top: 4, width: 100, height: 28 },
    { left: 76, top: 4, width: 180, height: 28 },
    { left: 262, top: 4, width: 100, height: 28 },
  ]);
  expect(contains(regions, 73, 18)).toBe(true);
  expect(contains(regions, 1, 18)).toBe(false);
  expect(contains(regions, 199, 18)).toBe(false);
  for (const region of regions) {
    expect(region.left).toBeGreaterThanOrEqual(0);
    expect(region.left + region.width).toBeLessThanOrEqual(200);
    expect(region.top).toBeGreaterThanOrEqual(0);
    expect(region.top + region.height).toBeLessThanOrEqual(36);
  }
});

it('handles an empty strip, overlapping tabs and zero-sized hidden strips', () => {
  expect(tabStripDragRegions(200, 36, [])).toEqual([{ left: 0, top: 0, width: 200, height: 36 }]);
  expect(tabStripDragRegions(0, 0, [])).toEqual([]);
  const regions = tabStripDragRegions(200, 36, [
    { left: 0, top: 0, width: 120, height: 36 },
    { left: 100, top: 0, width: 100, height: 36 },
  ]);
  expect(regions).toEqual([]);
});
