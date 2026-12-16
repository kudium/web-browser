/**
 * Geometry shared by renderer panel frames and main-process native views.
 * Keep in step with --panel-radius, --panel-gap and --panel-header-height in
 * renderer/index.css; panelFrame.test.ts checks that they match.
 */
export const PANEL_RADIUS = 12;
export const PANEL_GAP = 8;
export const PANEL_HEADER_HEIGHT = 36;
/** Native content inside a frame that draws its own 1px border. */
export const PANEL_INNER_RADIUS = PANEL_RADIUS - 1;

export interface PanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where each column starts and ends as a share of the width without gaps. */
const shares = (weights: readonly number[]) => {
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  let before = 0;
  return weights.map((weight) => {
    const start = before / total;
    before += weight;
    return { start, size: weight / total };
  });
};

/**
 * Whole-pixel page areas, so native views never overlap a gap or a header.
 * Pages share the width by weight; a single page has one weight.
 */
export function pageSlots(
  area: PanelRect,
  weights: readonly number[],
  headerHeight = 0
): PanelRect[] {
  const space = Math.max(0, area.width - PANEL_GAP * (weights.length - 1));
  const top = Math.round(area.y + headerHeight);
  const bottom = Math.round(area.y + area.height);
  return shares(weights).map(({ start, size }, index) => {
    const x = area.x + space * start + PANEL_GAP * index;
    const left = Math.round(x);
    return {
      x: left,
      y: top,
      width: Math.max(0, Math.round(x + space * size) - left),
      height: Math.max(0, bottom - top),
    };
  });
}

/** The same columns as pageSlots, expressed for the renderer's frames. */
export function pageFrameStyle(index: number, weights: readonly number[]) {
  const space = `(100% - ${PANEL_GAP * (weights.length - 1)}px)`;
  const { start, size } = shares(weights)[index];
  return {
    left: `calc(${space} * ${start} + ${PANEL_GAP * index}px)`,
    width: `calc(${space} * ${size})`,
  };
}

/** The gap after a column, where its divider sits. */
export function pageDividerLeft(index: number, weights: readonly number[]) {
  const space = `(100% - ${PANEL_GAP * (weights.length - 1)}px)`;
  const { start, size } = shares(weights)[index];
  return `calc(${space} * ${start + size} + ${PANEL_GAP * index}px)`;
}
